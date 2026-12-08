import fs from 'node:fs/promises';
import path from 'node:path';

export function sanitizeFilename(input: string): string {
  return (
    input
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 60) || 'curriculo'
  );
}

export async function readArtifact(filePath: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(filePath);
  } catch {
    return null;
  }
}

export async function deleteArtifact(filePath: string | null): Promise<void> {
  if (!filePath) return;
  await fs.rm(filePath, { force: true }).catch(() => {});
}

export async function persistResumeArtifact(
  artifactsDir: string,
  exportId: string,
  format: 'docx' | 'pdf',
  buffer: Buffer
): Promise<string> {
  await fs.mkdir(artifactsDir, { recursive: true });
  const filePath = path.join(artifactsDir, `${exportId}.${format}`);
  try {
    await fs.writeFile(filePath, buffer, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) {
      await deleteArtifact(filePath);
    }
    throw error;
  }
  return filePath;
}
