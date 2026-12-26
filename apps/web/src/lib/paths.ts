/** Where the conversation of an application lives. */
export function applicationPath(id: string): string {
  return `/applications/${encodeURIComponent(id)}`;
}
