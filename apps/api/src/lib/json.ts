/** Parses stored JSON; missing or unreadable text counts as no value. */
export function parseJsonOrNull<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Parses a stored JSON list of strings; anything else counts as an empty list. */
export function safeParseStringArray(raw: string | null | undefined): string[] {
  const parsed = parseJsonOrNull<unknown>(raw);
  return Array.isArray(parsed) ? parsed.map((value) => String(value)) : [];
}
