/** The value a date and time field takes, in the person's time zone; empty without a date. */
export function toDateTimeField(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(+date - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** The moment typed in a date and time field, or null while it is incomplete. */
export function fromDateTimeField(value: string): string | null {
  const date = new Date(value);
  return value && !Number.isNaN(+date) ? date.toISOString() : null;
}

/** The start of the day `days` from now, in the person's time zone. */
export function reminderAfter(days: number, now = new Date()): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days).toISOString();
}
