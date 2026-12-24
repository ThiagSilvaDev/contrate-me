/** Why a file cannot be read; the message for the person comes from the kind. */
export type CvFileProblem =
  | 'too-big'
  | 'type'
  | 'old-word'
  | 'protected'
  | 'unreadable'
  | 'corrupt'
  | 'no-text'
  | 'too-many-pages'
  | 'reader';

/** Carries no file name and no content, so nothing personal ends up in an error report. */
export class CvFileError extends Error {
  constructor(readonly problem: CvFileProblem) {
    super(`CV file: ${problem}`);
    this.name = 'CvFileError';
  }
}
