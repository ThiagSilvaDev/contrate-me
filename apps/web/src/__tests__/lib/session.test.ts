import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claimPrivateData, clearPrivateData } from '../../lib/private-data.js';
import { loginPath, safeReturnPath } from '../../lib/sign-in-return.js';

const DRAFTS = 'contrate-me:chat-drafts';
const ORIGIN = 'https://app.example.com';

function storage(): Storage {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    clear: () => values.clear(),
    key: () => null,
    length: 0
  };
}

const replace = vi.fn();

beforeEach(() => {
  vi.resetModules();
  replace.mockReset();
  vi.stubGlobal('localStorage', storage());
  vi.stubGlobal('sessionStorage', storage());
  vi.stubGlobal('$state', (value: unknown) => value);
  vi.stubGlobal('$derived', (value: unknown) => value);
  vi.stubGlobal('window', {
    location: { origin: ORIGIN, pathname: '/profile', search: '?secao=idiomas', replace }
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('what a browser keeps of a person', () => {
  it('stays for the same person and goes when someone else signs in', () => {
    // Drafts from before there were accounts go to the first person who signs in.
    localStorage.setItem(DRAFTS, 'rascunho');
    claimPrivateData('marina');
    claimPrivateData('marina');
    expect(localStorage.getItem(DRAFTS)).toBe('rascunho');
    claimPrivateData('bruno');
    expect(localStorage.getItem(DRAFTS)).toBeNull();
  });

  it('is cleared at sign-out, but not the theme', () => {
    localStorage.setItem(DRAFTS, 'rascunho');
    localStorage.setItem('contrate-me:theme', 'dark');
    sessionStorage.setItem('contrate-me:chat-start', 'x');
    clearPrivateData();
    expect(localStorage.getItem(DRAFTS)).toBeNull();
    expect(sessionStorage.getItem('contrate-me:chat-start')).toBeNull();
    expect(localStorage.getItem('contrate-me:theme')).toBe('dark');
  });
});

describe('where sign-in returns to', () => {
  it('accepts only paths of this app', () => {
    expect(safeReturnPath('/applications/1?x=y', ORIGIN)).toBe('/applications/1?x=y');
    for (const unsafe of [
      null,
      '',
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      '/.//evil.example',
      '/..//evil.example/x',
      '/%2e//evil.example',
      '/a/..//evil.example',
      'javascript:alert(1)',
      '/login?next=/login'
    ]) {
      expect(safeReturnPath(unsafe, ORIGIN)).toBe('/');
    }
  });

  it('remembers the page the person was on', () => {
    expect(loginPath('/')).toBe('/login');
    expect(loginPath('/profile?secao=idiomas', 'X')).toBe(
      '/login?next=%2Fprofile%3Fsecao%3Didiomas&error=X'
    );
  });
});

describe('session', () => {
  const user = { id: 'marina', email: 'marina@exemplo.com', name: '', role: 'member' };
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const unauthenticated = () => answer({ error: 'Entre de novo.', code: 'UNAUTHENTICATED' }, 401);

  async function setup() {
    const { session } = await import('../../lib/session.svelte.js');
    const { request } = await import('../../lib/api/http.js');
    return { session, request };
  }

  it('tells nobody signed in from a server that does not answer', async () => {
    const { session } = await setup();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(unauthenticated()));
    await session.load();
    expect(session.status).toBe('signed-out');
    expect(replace).not.toHaveBeenCalled();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await session.load();
    expect(session.status).toBe('failed');
  });

  it('opens the sign-in page once when the session ends, keeping drafts', async () => {
    const { session, request } = await setup();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(answer(user)));
    await session.load();
    expect(session.status).toBe('signed-in');
    localStorage.setItem(DRAFTS, 'rascunho');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => unauthenticated())
    );
    await Promise.allSettled([request('/api/profile'), request('/api/settings')]);
    await vi.waitFor(() => expect(replace).toHaveBeenCalled());
    expect(replace.mock.calls).toEqual([
      ['/login?next=%2Fprofile%3Fsecao%3Didiomas&error=SESSION_EXPIRED']
    ]);
    expect(localStorage.getItem(DRAFTS)).toBe('rascunho');
    expect(session.user).toBeNull();
  });

  it('clears what the browser kept at sign-out, only once the server ended the session', async () => {
    const { session } = await setup();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(answer(user)));
    await session.load();
    localStorage.setItem(DRAFTS, 'rascunho');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(answer({ error: 'Falhou' }, 500)));
    await expect(session.signOut()).rejects.toThrow('Falhou');
    expect(localStorage.getItem(DRAFTS)).toBe('rascunho');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(answer({ success: true })));
    await session.signOut();
    expect(localStorage.getItem(DRAFTS)).toBeNull();
    expect(replace).toHaveBeenCalledWith('/login');
  });
});
