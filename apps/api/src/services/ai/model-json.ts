import type { z } from 'zod';

/** The JSON object in a model answer, without a Markdown fence or text around it. */
export function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  return trimmed;
}

export type ModelJsonFailure = 'truncated' | 'empty' | 'invalid_json' | 'schema';

export type ParsedModelJson<T> =
  | { ok: true; value: T }
  | {
      ok: false;
      reason: ModelJsonFailure;
      /** What went wrong, in English, for the usage log. */
      detail: string;
      /** The corrective message sent to the model on the retry. */
      modelFeedback: string;
      /** What went wrong in pt-BR, kept in the error when the retry fails too. */
      userError: string;
    };

const TRUNCATED_FEEDBACK =
  'The previous response was truncated. Redo the task returning only the minimum needed (only the items that actually change) and shorter texts, in the requested JSON format.';

const failure = (
  reason: ModelJsonFailure,
  detail: string,
  userError: string
): ParsedModelJson<never> => ({
  ok: false,
  reason,
  detail,
  userError,
  modelFeedback:
    reason === 'truncated'
      ? TRUNCATED_FEEDBACK
      : `The previous response failed validation: ${detail}. Fix it and return only the valid JSON object in the requested format, using the data provided.`
});

/**
 * Reads a model answer as the JSON object `schema` describes. A truncated answer is
 * never parsed: a cut-off object can still be valid JSON with items missing.
 */
export function parseModelJson<T extends z.ZodTypeAny>(
  raw: string,
  schema: T,
  { truncated = false }: { truncated?: boolean } = {}
): ParsedModelJson<z.infer<T>> {
  if (truncated) return failure('truncated', 'truncated response', 'Resposta truncada');
  // DeepSeek's JSON mode may answer with blank content; that is retried like bad JSON.
  if (!raw.trim()) return failure('empty', 'the response was empty', 'A resposta veio vazia');
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonString(raw));
  } catch {
    return failure(
      'invalid_json',
      'the content is not a valid JSON object',
      'O conteúdo não é um objeto JSON válido'
    );
  }
  const result = schema.safeParse(parsed);
  if (result.success) return { ok: true, value: result.data as z.infer<T> };
  const issues = (root: string) =>
    result.error.issues.map(({ path, code }) => `${path.join('.') || root} (${code})`).join(', ');
  return failure('schema', issues('response'), issues('resposta'));
}
