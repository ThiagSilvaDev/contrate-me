import { MAX_CV_TEXT_LENGTH } from '@vitfolio/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CvFileError } from '../../../features/profile/import/read/cv-file-error.js';
import { ApiError } from '../../../lib/api/http.js';
import { CvImport } from '../../../features/profile/import/state/cv-import.svelte.js';
import { buildDraft, buildProfile, SOURCE_TEXT } from './import-fixtures.js';

const FILE = {} as Blob;

function setup() {
  const deps = {
    readFile: vi.fn(async (_file: Blob, _signal: AbortSignal) => SOURCE_TEXT),
    draft: vi.fn(async (_text: string, _signal: AbortSignal) => buildDraft()),
    loadProfile: vi.fn(async () => buildProfile()),
    save: vi.fn(async (_input: unknown) => buildProfile())
  };
  const view = { focusStep: vi.fn(), focusField: vi.fn() };
  return { deps, view, flow: new CvImport(deps, view) };
}

describe('CvImport', () => {
  let { deps, view, flow } = setup();
  beforeEach(() => {
    ({ deps, view, flow } = setup());
  });

  it('goes from the file to the review and the profile', async () => {
    const importing = flow.chooseFile(FILE);
    expect([flow.step, flow.stage, flow.isDirty]).toEqual(['processing', 'reading', false]);
    await importing;
    expect(deps.draft).toHaveBeenCalledWith(SOURCE_TEXT, expect.any(AbortSignal));
    expect([flow.step, flow.sourceText, flow.isDirty]).toEqual(['review', SOURCE_TEXT, true]);
    expect(view.focusStep).toHaveBeenCalledTimes(2);

    expect(await flow.save()).toEqual(buildProfile());
    expect(deps.save).toHaveBeenCalledTimes(1);
    // Nothing of the CV stays behind.
    expect([flow.step, flow.sourceText, flow.review, flow.isDirty]).toEqual([
      'choose',
      '',
      null,
      false
    ]);
  });

  it('opens on the text field when asked to, also after starting over', () => {
    const pasting = new CvImport(deps, view, 'paste');
    expect(pasting.mode).toBe('paste');
    pasting.setMode('file');
    pasting.reset();
    expect(pasting.mode).toBe('paste');
    expect(flow.mode).toBe('file');
  });

  it('checks the pasted text before sending it', async () => {
    flow.setMode('paste');
    flow.text = 'Bruno';
    await flow.submitText();
    expect(flow.textError).toContain('muito curto');
    expect(view.focusField).toHaveBeenCalledWith('text');
    expect(deps.draft).not.toHaveBeenCalled();

    flow.text = `  ${SOURCE_TEXT}  `;
    await flow.submitText();
    expect(deps.draft).toHaveBeenCalledWith(SOURCE_TEXT.trim(), expect.any(AbortSignal));
    expect(flow.step).toBe('review');
  });

  it('hands over the text of a file that is too long, to be shortened', async () => {
    const long = 'a'.repeat(MAX_CV_TEXT_LENGTH + 1);
    deps.readFile.mockResolvedValueOnce(long);
    await flow.chooseFile(FILE);
    expect([flow.step, flow.mode, flow.text]).toEqual(['choose', 'paste', long]);
    expect(flow.textError).toContain('30 mil caracteres');
    expect(deps.draft).not.toHaveBeenCalled();
  });

  it('explains a file that cannot be read, with nothing to retry', async () => {
    deps.readFile.mockRejectedValueOnce(new CvFileError('no-text'));
    await flow.chooseFile(FILE);
    expect(flow.step).toBe('choose');
    expect(flow.problem?.title).toContain('Não encontramos texto');
    expect(flow.problem?.canRetry).toBeUndefined();
  });

  it('tries the same text again after a failure, without reading the file again', async () => {
    deps.draft.mockRejectedValueOnce(new ApiError('A IA está ocupada.', 503));
    await flow.chooseFile(FILE);
    expect(flow.problem).toMatchObject({ message: 'A IA está ocupada.', canRetry: true });
    await flow.retry();
    expect(flow.step).toBe('review');
    expect(flow.problem).toBeNull();
    expect(deps.readFile).toHaveBeenCalledTimes(1);
  });

  it('sends the text as it is now when a pasted one is tried again', async () => {
    deps.draft.mockRejectedValueOnce(new ApiError('A IA está ocupada.', 503));
    flow.setMode('paste');
    flow.text = SOURCE_TEXT;
    await flow.submitText();
    flow.text = `${SOURCE_TEXT} Liderou o time.`;
    await flow.retry();
    expect(deps.draft.mock.lastCall![0]).toContain('Liderou o time.');
    expect(flow.step).toBe('review');
  });

  it.each([
    [
      'a file that moved',
      new DOMException('The requested file could not be read', 'NotReadableError')
    ],
    ['a reader that gave up', new RangeError('Maximum call stack size exceeded')]
  ])('explains %s in Portuguese, with nothing to retry', async (_case, failure) => {
    deps.readFile.mockRejectedValueOnce(failure);
    await flow.chooseFile(FILE);
    expect(flow.step).toBe('choose');
    expect(flow.problem?.message).toMatch(/Escolha|Cole|cole/);
    expect(`${flow.problem?.title} ${flow.problem?.message}`).not.toContain(failure.message);
    expect(flow.problem?.canRetry).toBeUndefined();
  });

  it('never shows a message that is not for the person', async () => {
    deps.draft.mockRejectedValueOnce(new TypeError('Cannot read properties of undefined'));
    await flow.chooseFile(FILE);
    expect(flow.problem).toMatchObject({
      message: 'Tente de novo em alguns instantes.',
      canRetry: true
    });
    await flow.retry();
    deps.save.mockRejectedValueOnce(new TypeError('Cannot read properties of undefined'));
    await flow.save();
    expect(flow.saveError).toBe('Tente de novo em alguns instantes.');
  });

  it('stops the request when cancelled, and ignores what arrives later', async () => {
    let answer!: (draft: ReturnType<typeof buildDraft>) => void;
    deps.draft.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    flow.setMode('paste');
    flow.text = SOURCE_TEXT;
    const running = flow.submitText();
    flow.cancel();
    expect(deps.draft.mock.calls[0]![1].aborted).toBe(true);
    expect([flow.step, flow.text]).toEqual(['choose', SOURCE_TEXT]);
    answer(buildDraft());
    await running;
    expect([flow.step, flow.review, flow.problem]).toEqual(['choose', null, null]);
  });

  it('stops the draft when the profile does not load', async () => {
    deps.loadProfile.mockRejectedValueOnce(new ApiError('Sem conexão.', 0));
    await flow.chooseFile(FILE);
    expect(flow.problem?.message).toBe('Sem conexão.');
    expect(deps.draft.mock.calls[0]![1].aborted).toBe(true);
  });

  it('shows what is missing at once, and takes the person to it when saving', async () => {
    const draft = buildDraft();
    draft.experiences[0]!.startDate = '';
    draft.languages[0]!.proficiency = '';
    deps.draft.mockResolvedValueOnce(draft);
    await flow.chooseFile(FILE);
    expect(Object.keys(flow.errors)).toHaveLength(2);

    expect(await flow.save()).toBeNull();
    expect(view.focusField).toHaveBeenLastCalledWith('experiences-0.startDate');
    expect(deps.save).not.toHaveBeenCalled();

    flow.review!.experiences[0]!.startDate = '2021';
    flow.clearError('experiences-0.startDate');
    flow.review!.languages[0]!.included = false;
    expect(await flow.save()).not.toBeNull();
    expect(deps.save).toHaveBeenCalledWith(
      expect.objectContaining({
        experiences: [expect.objectContaining({ startDate: '2021' })],
        languages: []
      })
    );
  });

  it('keeps the review when saving fails, and saves nothing empty', async () => {
    await flow.chooseFile(FILE);
    deps.save.mockRejectedValueOnce(new ApiError('Sem conexão.', 0));
    expect(await flow.save()).toBeNull();
    expect([flow.saveError, flow.step, flow.saving]).toEqual(['Sem conexão.', 'review', false]);

    const review = flow.review!;
    const items = [review.basics, review.experiences, review.skillCategories, review.languages];
    items.flat().forEach((item) => (item.included = false));
    expect(await flow.save()).toBeNull();
    expect(flow.saveError).toContain('pelo menos um item');
    expect(deps.save).toHaveBeenCalledTimes(1);
  });
});
