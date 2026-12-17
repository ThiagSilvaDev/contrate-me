import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChromeMock, jsonResponse } from './chrome-mock.js';

const API = 'http://127.0.0.1:3001';
const JOB_TEXT =
  'Buscamos pessoa desenvolvedora TypeScript com experiência em Node.js, Fastify e SQLite.';

function summary(id: string, jobUrl: string | null) {
  return {
    id,
    jobUrl,
    jobTitle: `Vaga ${id}`,
    companyName: 'Acme',
    createdAt: '2026-12-01T10:00:00.000Z',
    // Fields the extension does not read; the check must not depend on them.
    tracking: { status: 'something-new' }
  };
}

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

let fetchMock: FetchMock;
let mock: ReturnType<typeof installChromeMock>;

async function loadHandlers() {
  return import('../background/handlers.js');
}

async function loadApiClient() {
  return import('../background/api-client.js');
}

beforeEach(() => {
  vi.resetModules();
  mock = installChromeMock();
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('submitApplication', () => {
  it('posts the canonical URL, trimmed text and model, then opens the application', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 'app 1' }, 201));
    const { submitApplication } = await loadHandlers();

    const result = await submitApplication({
      jobUrl: 'https://www.linkedin.com/jobs/search/?currentJobId=42&keywords=x',
      rawJobText: `  ${JOB_TEXT}  `,
      model: { model: 'deepseek-flash', reasoning: 'low' }
    });

    expect(result).toEqual({
      ok: true,
      id: 'app 1',
      applicationUrl: 'http://localhost:5173/applications/app%201'
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API}/api/applications`);
    expect(init?.method).toBe('POST');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String(init?.body))).toEqual({
      jobUrl: 'https://www.linkedin.com/jobs/view/42/',
      rawJobText: JOB_TEXT,
      model: 'deepseek-flash',
      reasoning: 'low'
    });
    expect(mock.chrome.tabs.create).toHaveBeenCalledWith({
      url: 'http://localhost:5173/applications/app%201',
      active: true
    });
  });

  it('reports success with a warning when only opening the tab fails', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 'abc' }, 201));
    mock.chrome.tabs.create.mockRejectedValue(new Error('No window'));
    const { submitApplication } = await loadHandlers();

    const result = await submitApplication({ jobUrl: 'https://x.dev/job', rawJobText: JOB_TEXT });

    expect(result).toMatchObject({ ok: true, id: 'abc' });
    expect(result.ok && result.warning).toMatch(/não foi possível abrir a aba/);
  });

  it("surfaces the API's error message", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: 'Chave da IA ausente', code: 'NO_KEY' }, 400)
    );
    const { submitApplication } = await loadHandlers();

    const result = await submitApplication({ jobUrl: '', rawJobText: JOB_TEXT });

    expect(result).toEqual({ ok: false, error: 'Chave da IA ausente' });
    expect(mock.chrome.tabs.create).not.toHaveBeenCalled();
    expect(mock.chrome.action.setBadgeText).toHaveBeenCalledWith({ text: '!', tabId: undefined });
  });

  it('falls back to the HTTP status when the error body is not the API shape', async () => {
    fetchMock.mockResolvedValue(new Response('Bad gateway', { status: 502 }));
    const { submitApplication } = await loadHandlers();

    const result = await submitApplication({ jobUrl: '', rawJobText: JOB_TEXT });

    expect(result).toEqual({ ok: false, error: 'Falha ao enviar vaga (HTTP 502).' });
  });

  it('rejects a success response without an id', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ created: true }, 201));
    const { submitApplication } = await loadHandlers();

    const result = await submitApplication({ jobUrl: '', rawJobText: JOB_TEXT });

    expect(result).toEqual({ ok: false, error: 'A API respondeu em um formato inesperado.' });
    expect(console.error).toHaveBeenCalled();
  });

  it('reports an unreachable API', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const { submitApplication } = await loadHandlers();

    const result = await submitApplication({ jobUrl: '', rawJobText: JOB_TEXT });

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/Não foi possível conectar à API em http:\/\/127/);
  });

  it('times out a request the API never answers', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
        })
    );
    const { submitApplication } = await loadHandlers();
    const { SUBMIT_TIMEOUT_MS } = await loadApiClient();

    const pending = submitApplication({ jobUrl: '', rawJobText: JOB_TEXT });
    await vi.advanceTimersByTimeAsync(SUBMIT_TIMEOUT_MS);

    const result = await pending;
    expect(!result.ok && result.error).toMatch(/demorou demais/);
  });

  it('joins a repeated submission of the same job instead of posting twice', async () => {
    let resolve!: (res: Response) => void;
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
    const { submitApplication } = await loadHandlers();

    const first = submitApplication({
      jobUrl: 'https://x.dev/job?utm_source=a',
      rawJobText: JOB_TEXT
    });
    const second = submitApplication({ jobUrl: 'https://x.dev/job', rawJobText: JOB_TEXT });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    resolve(jsonResponse({ id: 'one' }, 201));

    expect(await first).toEqual(await second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mock.chrome.tabs.create).toHaveBeenCalledTimes(1);
  });

  it('rejects text below the minimum length without calling the API', async () => {
    const { submitApplication } = await loadHandlers();

    const result = await submitApplication({ jobUrl: '', rawJobText: 'curto' });

    expect(result.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('findDuplicateApplication', () => {
  const config = { apiBaseUrl: API, webBaseUrl: 'http://localhost:5173' };

  it('matches the same posting across tracking parameters', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([summary('a', 'https://x.dev/other'), summary('b', 'https://x.dev/job/')])
    );
    const { findDuplicateApplication } = await loadApiClient();

    const match = await findDuplicateApplication(config, 'https://x.dev/job?utm_source=li#apply');

    expect(match).toEqual({
      id: 'b',
      jobTitle: 'Vaga b',
      companyName: 'Acme',
      createdAt: '2026-12-01T10:00:00.000Z'
    });
  });

  it('reuses the list within the cache window and refetches after it', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(async () => jsonResponse([summary('a', 'https://x.dev/job')]));
    const { findDuplicateApplication, LIST_CACHE_TTL_MS } = await loadApiClient();

    await findDuplicateApplication(config, 'https://x.dev/job');
    await findDuplicateApplication(config, 'https://x.dev/other');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(LIST_CACHE_TTL_MS + 1);
    await findDuplicateApplication(config, 'https://x.dev/job');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('refetches the list after a successful submission', async () => {
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === 'POST' ? jsonResponse({ id: 'new' }, 201) : jsonResponse([])
    );
    const { findDuplicateApplication } = await loadApiClient();
    const { submitApplication } = await loadHandlers();

    await findDuplicateApplication(config, 'https://x.dev/job');
    await submitApplication({ jobUrl: 'https://x.dev/job', rawJobText: JOB_TEXT });
    await findDuplicateApplication(config, 'https://x.dev/job');

    const gets = fetchMock.mock.calls.filter(([, init]) => init?.method === 'GET');
    expect(gets).toHaveLength(2);
  });

  it('ignores a malformed list and does not cache it', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ applications: [] }))
      .mockResolvedValueOnce(jsonResponse([summary('a', 'https://x.dev/job')]));
    const { findDuplicateApplication } = await loadApiClient();

    expect(await findDuplicateApplication(config, 'https://x.dev/job')).toBeNull();
    expect(await findDuplicateApplication(config, 'https://x.dev/job')).toMatchObject({ id: 'a' });
  });
});

describe('background message listener', () => {
  async function loadListener() {
    await import('../background.js');
    const listener = mock.listeners.message;
    if (!listener) throw new Error('listener not registered');
    return listener;
  }

  it('ignores messages from other extensions', async () => {
    const listener = await loadListener();
    const respond = vi.fn();

    expect(listener({ type: 'CHECK_STATUS' }, { id: 'someone-else' }, respond)).toBe(false);
    expect(respond).not.toHaveBeenCalled();
  });

  it('rejects malformed requests', async () => {
    const listener = await loadListener();
    const respond = vi.fn();

    listener({ type: 'SUBMIT_APPLICATION', jobUrl: 1 }, { id: 'test-extension-id' }, respond);

    expect(respond).toHaveBeenCalledWith({ ok: false, error: 'Mensagem inválida.' });
  });

  it('answers a status check', async () => {
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/api/health') ? jsonResponse({ ok: true }) : jsonResponse([])
    );
    const listener = await loadListener();
    const respond = vi.fn();

    expect(
      listener(
        { type: 'CHECK_STATUS', jobUrl: 'https://x.dev/job' },
        { id: 'test-extension-id' },
        respond
      )
    ).toBe(true);

    await vi.waitFor(() => expect(respond).toHaveBeenCalled());
    expect(respond.mock.calls[0][0]).toMatchObject({ ok: true, apiOnline: true, duplicate: null });
  });
});
