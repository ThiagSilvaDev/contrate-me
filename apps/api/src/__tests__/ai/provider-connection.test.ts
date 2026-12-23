import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it, vi } from 'vitest';
import type { ModelChoice } from '@contrate-me/shared';
import { AiService } from '../../services/ai/index.js';
import { completion, mockJobAnalysis } from './ai-fixtures.js';

// With the real SDK and a real connection: what happens after the headers arrived.

const FLASH: ModelChoice = { model: 'deepseek-flash', reasoning: 'off' };
let server: http.Server;

afterEach(() => {
  server.closeAllConnections();
  server.close();
});

async function serviceFor(
  answer: (res: http.ServerResponse, request: number) => void,
  requestPolicy: { directTimeoutMs?: number; maxRetries: number }
) {
  let requests = 0;
  server = http.createServer((req, res) => {
    req.resume();
    res.writeHead(200, { 'content-type': 'application/json' });
    answer(res, ++requests);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const logUsage = vi.fn();
  const service = new AiService({
    getApiKey: () => 'sk-test',
    baseUrls: { deepseek: url, openai: url },
    logUsage,
    requestPolicy
  });
  return { service, logged: () => logUsage.mock.calls.map(([usage]) => usage) };
}

it('gives up on a provider that only sends empty lines', async () => {
  const { service, logged } = await serviceFor(
    (res) => {
      const lines = setInterval(() => res.write('\n'), 20);
      res.on('close', () => clearInterval(lines));
    },
    { directTimeoutMs: 200, maxRetries: 0 }
  );
  await expect(service.analyzeJob('Vaga', FLASH)).rejects.toMatchObject({ kind: 'timeout' });
  expect(logged()).toEqual([
    expect.objectContaining({
      outcome: 'failed',
      errorKind: 'timeout',
      assumedTokens: expect.any(Object)
    })
  ]);
});

it('asks again when the answer was cut halfway, and counts what it may have cost', async () => {
  const { service, logged } = await serviceFor(
    (res, request) => {
      const body = JSON.stringify(completion(mockJobAnalysis));
      if (request > 1) return void res.end(body);
      res.write(body.slice(0, 40), () => res.destroy());
    },
    { maxRetries: 1 }
  );
  await expect(service.analyzeJob('Vaga', FLASH)).resolves.toMatchObject({
    title: mockJobAnalysis.title
  });
  expect(logged()).toEqual([
    expect.objectContaining({ errorKind: 'network', assumedTokens: expect.any(Object) }),
    expect.objectContaining({ outcome: 'accepted', transportAttempt: 2 })
  ]);
});
