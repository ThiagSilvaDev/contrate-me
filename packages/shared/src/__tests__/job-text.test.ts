import { describe, expect, it } from 'vitest';
import { jobTextError, MAX_JOB_TEXT_LENGTH } from '../index.js';

describe('jobTextError', () => {
  it('accepts a posting, with links in it or not', () => {
    const job = 'Vaga de desenvolvimento com TypeScript e Node.js.';
    expect(jobTextError(job)).toBeNull();
    expect(jobTextError(`${job}\nhttps://empresa.com.br/vagas/123`)).toBeNull();
  });

  it('says when it is empty, too short or too long', () => {
    expect(jobTextError('  \n ')).toBe('Cole o texto da vaga.');
    expect(jobTextError('Desenvolvedora')).toContain('muito curto');
    expect(jobTextError('x'.repeat(MAX_JOB_TEXT_LENGTH + 1))).toBe(
      'O texto tem 20.001 caracteres; o limite é 20.000.'
    );
  });

  it.each([
    'https://www.linkedin.com/jobs/view/4012345678',
    'www.gupy.io/jobs/123456789012345678901234567890',
    'Veja esta vaga: https://www.linkedin.com/jobs/view/4012345678/?utm_source=share'
  ])('asks for the text instead of the link: %s', (text) => {
    expect(jobTextError(text)).toContain('O link da vaga não basta');
  });
});
