import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_INSTRUCTION_SKILL_CONTENT_LENGTH } from '@contrate-me/shared';
import { ApiError } from '../../lib/api/index.js';
import {
  INSTRUCTION_SKILL_TOO_LONG_MESSAGE,
  isMarkdownFileName,
  readInstructionSkillFile,
  instructionSkillErrorMessage,
  validateInstructionSkillContent
} from '../../features/settings/instruction-skill-import.js';

class FakeFileReader {
  static nextResult: string | null = '';
  static fail = false;
  static reads: { file: unknown; encoding?: string }[] = [];

  result: string | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  readAsText(file: unknown, encoding?: string) {
    FakeFileReader.reads.push({ file, encoding });
    queueMicrotask(() => {
      if (FakeFileReader.fail) {
        this.onerror?.();
        return;
      }
      this.result = FakeFileReader.nextResult;
      this.onload?.();
    });
  }
}

/** Builds a File stand-in: the node test environment only needs name and size. */
const fakeFile = (name: string, size: number) => ({ name, size }) as unknown as File;

function stubReader(result: string | null, fail = false) {
  FakeFileReader.nextResult = result;
  FakeFileReader.fail = fail;
  FakeFileReader.reads = [];
  vi.stubGlobal('FileReader', FakeFileReader);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('skill import helpers', () => {
  it('uses the same pt-BR limit message as the API', () => {
    expect(INSTRUCTION_SKILL_TOO_LONG_MESSAGE).toBe(
      'A skill passa do limite de 10.000 caracteres.'
    );
  });

  it('validates pasted text before sending it', () => {
    expect(validateInstructionSkillContent('   \n')).toBe(
      'Cole o texto da skill ou escolha um arquivo .md.'
    );
    expect(
      validateInstructionSkillContent('x'.repeat(MAX_INSTRUCTION_SKILL_CONTENT_LENGTH))
    ).toBeNull();
    expect(
      validateInstructionSkillContent('x'.repeat(MAX_INSTRUCTION_SKILL_CONTENT_LENGTH + 1))
    ).toBe(INSTRUCTION_SKILL_TOO_LONG_MESSAGE);
  });

  it('accepts only .md file names', () => {
    expect(isMarkdownFileName('SKILL.md')).toBe(true);
    expect(isMarkdownFileName('notas.MD')).toBe(true);
    expect(isMarkdownFileName('skill.txt')).toBe(false);
    expect(isMarkdownFileName('skill.md.pdf')).toBe(false);
  });

  it('reads a .md file with FileReader and keeps the file name', async () => {
    stubReader('---\nname: Tom direto\n---\nEscreva frases curtas.');
    const file = fakeFile('SKILL.md', 40);

    await expect(readInstructionSkillFile(file)).resolves.toEqual({
      fileName: 'SKILL.md',
      content: '---\nname: Tom direto\n---\nEscreva frases curtas.'
    });
    expect(FakeFileReader.reads).toEqual([{ file, encoding: 'utf-8' }]);
  });

  it('rejects other file types without reading them', async () => {
    stubReader('texto');
    await expect(readInstructionSkillFile(fakeFile('skill.txt', 5))).rejects.toThrow(
      'Escolha um arquivo .md.'
    );
    expect(FakeFileReader.reads).toHaveLength(0);
  });

  it('rejects files that can never fit the limit without reading them', async () => {
    stubReader('texto');
    await expect(
      readInstructionSkillFile(fakeFile('big.md', MAX_INSTRUCTION_SKILL_CONTENT_LENGTH * 4 + 1))
    ).rejects.toThrow(INSTRUCTION_SKILL_TOO_LONG_MESSAGE);
    expect(FakeFileReader.reads).toHaveLength(0);
  });

  it('rejects empty, too long and unreadable files with pt-BR messages', async () => {
    stubReader('  \n');
    await expect(readInstructionSkillFile(fakeFile('vazio.md', 3))).rejects.toThrow(
      'O arquivo está vazio.'
    );

    stubReader('é'.repeat(MAX_INSTRUCTION_SKILL_CONTENT_LENGTH + 1));
    await expect(readInstructionSkillFile(fakeFile('longo.md', 20_002))).rejects.toThrow(
      INSTRUCTION_SKILL_TOO_LONG_MESSAGE
    );

    stubReader(null, true);
    await expect(readInstructionSkillFile(fakeFile('falha.md', 10))).rejects.toThrow(
      'Não foi possível ler o arquivo.'
    );
  });

  it('shows API errors as sent and hides raw network errors', () => {
    const apiError = new ApiError(
      'Você já tem 30 skills salvas. Exclua uma antes de importar outra.',
      400
    );
    expect(instructionSkillErrorMessage(apiError, 'Falhou.')).toBe(
      'Você já tem 30 skills salvas. Exclua uma antes de importar outra.'
    );
    expect(instructionSkillErrorMessage(new TypeError('Failed to fetch'), 'Falhou.')).toBe(
      'Falhou.'
    );
    expect(instructionSkillErrorMessage('boom', 'Falhou.')).toBe('Falhou.');
    expect(instructionSkillErrorMessage(new Error('Escolha um arquivo .md.'), 'Falhou.')).toBe(
      'Escolha um arquivo .md.'
    );
  });
});
