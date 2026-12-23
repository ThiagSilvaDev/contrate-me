import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { KeyedMutex } from '../../lib/keyed-mutex.js';

const run = promisify(execFile);

/** Kills a whole process group; a group that already exited is not an error. */
function killGroup(pid: number): void {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    // ESRCH: nothing left in the group.
  }
}

/**
 * Runs a command in its own process group and kills the whole group when it fails or
 * times out. `soffice` is a wrapper that starts `soffice.bin`; killing only the wrapper
 * would leave `soffice.bin` holding the shared profile and blocking later conversions.
 */
export function runInProcessGroup(
  command: string,
  args: readonly string[],
  timeoutMs: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let timedOut = false;
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      if (stderr.length < 64 * 1024) stderr += chunk;
    });
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid !== undefined) killGroup(child.pid);
    }, timeoutMs);
    const fail = (error: Error) => {
      clearTimeout(timer);
      if (child.pid !== undefined) killGroup(child.pid);
      reject(error);
    };
    child.once('error', fail);
    child.once('close', (code, signal) => {
      if (!timedOut && code === 0) {
        clearTimeout(timer);
        resolve();
        return;
      }
      const reason = timedOut
        ? `timed out after ${timeoutMs} ms`
        : `exited with ${signal ?? `code ${code}`}`;
      fail(new Error(`${command} ${reason}${stderr ? `: ${stderr.trim()}` : ''}`));
    });
  });
}

export type PdfExporter = (docx: Buffer) => Promise<{ buffer: Buffer; pageCount: number | null }>;

export interface PdfExporterOptions {
  /**
   * LibreOffice user profile reused by every conversion. Creating a fresh profile
   * costs seconds per call, but one profile cannot serve two soffice processes at once,
   * so conversions through one exporter run one at a time.
   */
  profileDir: string;
  /** The LibreOffice binary; `soffice` on PATH by default. */
  command?: string;
  timeoutMs?: number;
}

export function createPdfExporter({
  profileDir,
  command = 'soffice',
  timeoutMs = 20_000
}: PdfExporterOptions): PdfExporter {
  const queue = new KeyedMutex<string>();
  const profileUrl = pathToFileURL(profileDir).href;

  const convert: PdfExporter = async (docx) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vitfolio-pdf-'));
    const input = path.join(dir, 'curriculo.docx');
    const output = path.join(dir, 'curriculo.pdf');
    try {
      await fs.mkdir(profileDir, { recursive: true });
      await fs.writeFile(input, docx);
      try {
        await runInProcessGroup(
          command,
          [
            `-env:UserInstallation=${profileUrl}`,
            '--headless',
            '--norestore',
            '--convert-to',
            'pdf:writer_pdf_Export',
            '--outdir',
            dir,
            input
          ],
          timeoutMs
        );
      } catch (error) {
        // The whole soffice process group is dead by now, but a killed soffice leaves its
        // profile lock behind, which would block the next run. Conversions are serialized,
        // so no other process holds it.
        await fs.rm(path.join(profileDir, '.lock'), { force: true }).catch(() => {});
        throw error;
      }
      const buffer = await fs.readFile(output);
      if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
        throw new Error('Arquivo PDF inválido.');
      }
      const { stdout } = await run('pdfinfo', [output], {
        timeout: 3000,
        env: { ...process.env, LC_ALL: 'C' }
      }).catch(() => ({ stdout: '' }));
      const pageCount = stdout.match(/^Pages:\s+(\d+)\s*$/m)?.[1];
      return { buffer, pageCount: pageCount ? Number(pageCount) : null };
    } finally {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  };

  return (docx) => queue.run(profileDir, () => convert(docx));
}

export interface PdfExportHealth {
  ok: boolean;
  version?: string;
}

export async function pdfExportHealth(command = 'soffice'): Promise<PdfExportHealth> {
  try {
    const { stdout } = await run(command, ['--version'], { timeout: 2000 });
    return { ok: true, version: stdout.trim() };
  } catch {
    return { ok: false };
  }
}

/**
 * Remembers a health check's answer for `ttlMs`, so polling `/api/health` does not
 * start a LibreOffice process each time. Concurrent callers share one pending check.
 */
export function cachedHealthCheck<T>(
  check: () => Promise<T>,
  ttlMs = 60_000,
  now: () => number = Date.now
): () => Promise<T> {
  let cached: { value: Promise<T>; at: number } | null = null;
  return () => {
    if (!cached || now() - cached.at >= ttlMs) {
      const value = check();
      const entry = { value, at: now() };
      cached = entry;
      // A failed check is not remembered.
      value.catch(() => {
        if (cached === entry) cached = null;
      });
    }
    return cached.value;
  };
}
