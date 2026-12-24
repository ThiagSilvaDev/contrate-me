import { MAX_CV_TEXT_LENGTH } from '@vitfolio/shared';
import { ApiError } from '$lib/api/http.js';
import { CvFileError, type CvFileProblem } from '../read/cv-file-error.js';
import { MAX_CV_FILE_MB } from '../read/read-cv-file.js';

export interface ImportProblem {
  title: string;
  message: string;
  /** The same text can be sent again as it is. */
  canRetry?: boolean;
}

const FILE_PROBLEMS: Record<CvFileProblem, ImportProblem> = {
  'too-big': {
    title: 'O arquivo é muito grande',
    message: `Use um arquivo de até ${MAX_CV_FILE_MB} MB ou cole o texto do currículo.`
  },
  type: {
    title: 'Não conseguimos ler esse tipo de arquivo',
    message: 'Escolha um arquivo PDF ou DOCX, ou cole o texto do currículo.'
  },
  'old-word': {
    title: 'Esse arquivo é de uma versão antiga do Word',
    message: 'Abra o arquivo, salve como DOCX ou PDF e escolha de novo.'
  },
  protected: {
    title: 'O arquivo está protegido por senha',
    message: 'Salve uma cópia sem senha e escolha de novo, ou cole o texto do currículo.'
  },
  unreadable: {
    title: 'Não conseguimos ler o arquivo',
    message: 'Ele pode ter mudado de lugar. Escolha o arquivo de novo ou cole o texto do currículo.'
  },
  corrupt: {
    title: 'Não conseguimos abrir o arquivo',
    message: 'Ele pode estar danificado. Salve o currículo de novo ou cole o texto.'
  },
  'no-text': {
    title: 'Não encontramos texto nesse arquivo',
    message: 'Ele parece ser uma imagem ou um documento escaneado. Cole o texto do currículo.'
  },
  'too-many-pages': {
    title: 'O arquivo tem páginas demais para um currículo',
    message: 'Escolha um arquivo menor ou cole só o texto do currículo.'
  },
  reader: {
    title: 'O leitor de arquivos não abriu',
    message: 'Confira a sua conexão e escolha o arquivo de novo, ou cole o texto do currículo.'
  }
};

export const TEXT_TOO_LONG = `O texto passa de ${MAX_CV_TEXT_LENGTH / 1000} mil caracteres. Apague o que não for importante para o seu perfil e continue.`;

/** Only the API writes for the person; the browser's own messages are in English. */
export const messageOf = (err: unknown): string =>
  err instanceof ApiError ? err.message : 'Tente de novo em alguns instantes.';

/** A file that failed has to be chosen again; its text, once read, can be sent again. */
export function toImportProblem(err: unknown, stage: 'reading' | 'organizing'): ImportProblem {
  if (err instanceof CvFileError) return FILE_PROBLEMS[err.problem];
  if (stage === 'reading') return FILE_PROBLEMS.corrupt;
  return {
    title: 'Não foi possível organizar o currículo',
    message: messageOf(err),
    canRetry: true
  };
}
