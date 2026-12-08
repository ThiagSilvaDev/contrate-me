function dispatchSseBlock<T>(block: string, onEvent: (event: T) => void): void {
  const dataLines: string[] = [];

  for (const rawLine of block.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return;

  const payload = dataLines.join('\n').trim();
  if (!payload) return;

  onEvent(JSON.parse(payload) as T);
}

export async function readSseStream<T>(
  response: Response,
  onEvent: (event: T) => void
): Promise<void> {
  if (!response.body) return;

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }

      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n');

      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';

      for (const block of blocks) {
        dispatchSseBlock(block, onEvent);
      }
    }

    const residual = buffer.replace(/\r\n/g, '\n').trim();
    if (residual) {
      for (const block of residual.split('\n\n')) {
        dispatchSseBlock(block, onEvent);
      }
    }
  } finally {
    reader.releaseLock();
  }
}
