import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { extractJsonString, parseModelJson } from '../../services/ai/model-json.js';

const schema = z.object({ title: z.string().min(1), count: z.number() });

describe('parseModelJson', () => {
  it('reads a valid object, even inside a fence or text', () => {
    expect(parseModelJson('{"title":"Dev","count":2}', schema)).toEqual({
      ok: true,
      value: { title: 'Dev', count: 2 }
    });
    expect(parseModelJson('Resposta:\n```json\n{"title":"Dev","count":2}\n```', schema)).toEqual({
      ok: true,
      value: { title: 'Dev', count: 2 }
    });
  });

  it('never parses a truncated answer, even when it is valid JSON', () => {
    expect(parseModelJson('{"title":"Dev","count":2}', schema, { truncated: true })).toMatchObject({
      ok: false,
      reason: 'truncated',
      userError: 'Resposta truncada',
      modelFeedback: expect.stringContaining('was truncated')
    });
  });

  it.each([
    ['', 'empty', 'A resposta veio vazia'],
    ['   ', 'empty', 'A resposta veio vazia'],
    ['isto não é JSON', 'invalid_json', 'O conteúdo não é um objeto JSON válido']
  ] as const)('reports %j as %s', (raw, reason, userError) => {
    const result = parseModelJson(raw, schema);
    expect(result).toMatchObject({ ok: false, reason, userError });
    expect(!result.ok && result.modelFeedback).toContain('failed validation');
  });

  it('lists schema issues in English for the model and in pt-BR for the error', () => {
    const result = parseModelJson('{"title":"","count":"2"}', schema);
    expect(result).toEqual({
      ok: false,
      reason: 'schema',
      detail: 'title (too_small), count (invalid_type)',
      userError: 'title (too_small), count (invalid_type)',
      modelFeedback: expect.stringContaining(
        'failed validation: title (too_small), count (invalid_type)'
      )
    });
    expect(parseModelJson('[]', schema)).toMatchObject({
      reason: 'schema',
      detail: 'response (invalid_type)',
      userError: 'resposta (invalid_type)'
    });
  });

  it('extracts the outermost object from text around it', () => {
    expect(extractJsonString('Claro! {"a":{"b":1}} Espero ter ajudado.')).toBe('{"a":{"b":1}}');
    expect(extractJsonString('sem objeto')).toBe('sem objeto');
  });
});
