import { MAX_JOB_TEXT_LENGTH, MIN_JOB_TEXT_LENGTH } from './constants.js';

const LINK = /\b(?:https?:\/\/|www\.)\S+/gi;

/**
 * What is wrong with a pasted job, or null when it can be analyzed. Links are never opened,
 * so one alone, or with the short text a phone shares along with it, is not a job. The web
 * says it next to the field and the API refuses the same texts.
 */
export function jobTextError(text: string): string | null {
  const job = text.trim();
  if (!job) return 'Cole o texto da vaga.';
  if (job.length > MAX_JOB_TEXT_LENGTH) {
    const [length, limit] = [job.length, MAX_JOB_TEXT_LENGTH].map((n) => n.toLocaleString('pt-BR'));
    return `O texto tem ${length} caracteres; o limite é ${limit}.`;
  }
  const written = job.replace(LINK, '').trim();
  if (written.length >= MIN_JOB_TEXT_LENGTH) return null;
  return written === job
    ? `O texto está muito curto. Cole pelo menos ${MIN_JOB_TEXT_LENGTH} caracteres da descrição da vaga.`
    : 'O link da vaga não basta, porque o app não abre links. Abra a vaga, copie a descrição e cole aqui.';
}
