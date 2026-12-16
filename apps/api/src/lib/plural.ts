/** "1 ajuste", "3 ajustes": the count with the word in the right number. */
export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}
