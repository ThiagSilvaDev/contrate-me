import {
  MAX_INSTRUCTION_SKILL_CONTENT_LENGTH,
  type ImportInstructionSkillInput
} from '@contrate-me/shared';
import { ApiError } from '$lib/api/index.js';
import { formatNumber } from '$lib/format.js';

// UTF-8 uses at most 4 bytes per character, so anything larger can never fit the limit.
const MAX_INSTRUCTION_SKILL_FILE_BYTES = MAX_INSTRUCTION_SKILL_CONTENT_LENGTH * 4;

export const INSTRUCTION_SKILL_TOO_LONG_MESSAGE = `A skill passa do limite de ${formatNumber(MAX_INSTRUCTION_SKILL_CONTENT_LENGTH)} caracteres.`;

/** Returns a pt-BR validation message, or null when the text can be sent to the API. */
export function validateInstructionSkillContent(content: string): string | null {
  if (!content.trim()) return 'Cole o texto da skill ou escolha um arquivo .md.';
  if (content.length > MAX_INSTRUCTION_SKILL_CONTENT_LENGTH)
    return INSTRUCTION_SKILL_TOO_LONG_MESSAGE;
  return null;
}

export function isMarkdownFileName(name: string): boolean {
  return /\.md$/i.test(name.trim());
}

/** Reads a local .md file with FileReader and returns the payload for POST /api/instruction-skills. */
export function readInstructionSkillFile(file: File): Promise<ImportInstructionSkillInput> {
  if (!isMarkdownFileName(file.name)) {
    return Promise.reject(new Error('Escolha um arquivo .md.'));
  }
  if (file.size > MAX_INSTRUCTION_SKILL_FILE_BYTES) {
    return Promise.reject(new Error(INSTRUCTION_SKILL_TOO_LONG_MESSAGE));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const problem = validateInstructionSkillContent(content);
      if (problem) {
        reject(
          new Error(
            problem === INSTRUCTION_SKILL_TOO_LONG_MESSAGE ? problem : 'O arquivo está vazio.'
          )
        );
        return;
      }
      resolve({ fileName: file.name, content });
    };
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    reader.readAsText(file, 'utf-8');
  });
}

/** Turns any thrown value into a pt-BR message that is safe to show in the UI. */
export function instructionSkillErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && !(err instanceof TypeError) && err.message) return err.message;
  return fallback;
}
