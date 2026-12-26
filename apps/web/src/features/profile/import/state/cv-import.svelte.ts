import {
  ImportCvTextInputSchema,
  MAX_CV_TEXT_LENGTH,
  type FullProfile,
  type ProfileImportDraft,
  type ProfileImportInput
} from '@vitfolio/shared';
import {
  messageOf,
  TEXT_TOO_LONG,
  toImportProblem,
  type ImportProblem
} from './import-problems.js';
import {
  buildImportInput,
  buildReview,
  countToSave,
  findReviewErrors,
  type ImportReview,
  type ReviewErrors
} from './import-review.js';

export interface CvImportDeps {
  readFile: (file: Blob, signal: AbortSignal) => Promise<string>;
  draft: (text: string, signal: AbortSignal) => Promise<ProfileImportDraft>;
  /** The profile as it is now, to tell what it already has. */
  loadProfile: () => Promise<FullProfile>;
  save: (input: ProfileImportInput) => Promise<FullProfile>;
}

/** What the controller needs from the screen. */
export interface CvImportView {
  /** Takes the keyboard to the start of the step that has just opened. */
  focusStep: () => void;
  focusField: (errorKey: string) => void;
}

export type CvImportMode = 'file' | 'paste';

/** The import of a CV: choosing it, waiting, reviewing and saving. Nothing is kept outside it. */
export class CvImport {
  step = $state<'choose' | 'processing' | 'review'>('choose');
  mode = $state<CvImportMode>('file');
  stage = $state<'reading' | 'organizing'>('reading');
  /** Whether the text came from a file, which is one stage more. */
  fromFile = $state(false);
  /** What the person pasted, or what a file too long to import had. */
  text = $state('');
  textError = $state('');
  problem = $state<ImportProblem | null>(null);

  /** The text the review came from, for the person to compare. */
  sourceText = $state('');
  review = $state<ImportReview | null>(null);
  profile = $state.raw<FullProfile | null>(null);
  errors = $state<ReviewErrors>({});
  saveError = $state('');
  saving = $state(false);

  readonly toSave = $derived(
    this.review && this.profile ? countToSave(this.review, this.profile) : 0
  );
  /** Only a review takes work to do again. */
  readonly isDirty = $derived(this.review !== null);

  #running: AbortController | null = null;

  constructor(
    private readonly deps: CvImportDeps,
    private readonly view: CvImportView,
    /** What the choice opens with, also when it starts over. */
    private readonly startMode: CvImportMode = 'file'
  ) {
    this.mode = startMode;
  }

  setMode(mode: CvImportMode): void {
    this.mode = mode;
    this.problem = null;
    this.textError = '';
  }

  async chooseFile(file: Blob): Promise<void> {
    if (this.step !== 'choose') return;
    this.fromFile = true;
    this.sourceText = '';
    await this.#run('reading', async (signal) => {
      const text = await this.deps.readFile(file, signal);
      if (text.length > MAX_CV_TEXT_LENGTH) {
        this.text = text;
        this.mode = 'paste';
        this.textError = TEXT_TOO_LONG;
        this.#open('choose');
        this.view.focusField('text');
        return;
      }
      await this.#organize(text, signal);
    });
  }

  async submitText(): Promise<void> {
    if (this.step !== 'choose') return;
    const parsed = ImportCvTextInputSchema.safeParse({ text: this.text });
    if (!parsed.success) {
      this.textError = parsed.error.issues[0]!.message;
      this.view.focusField('text');
      return;
    }
    this.fromFile = false;
    await this.#run('organizing', (signal) => this.#organize(parsed.data.text, signal));
  }

  /** Tries again after a failure: the text of the file, or what is in the text field now. */
  async retry(): Promise<void> {
    if (!this.fromFile) return this.submitText();
    if (this.step !== 'choose' || !this.sourceText) return;
    const text = this.sourceText;
    await this.#run('organizing', (signal) => this.#organize(text, signal));
  }

  /** Stops reading or organizing, and goes back to the choice. */
  cancel(): void {
    if (!this.#running) return;
    this.#running.abort();
    this.#running = null;
    this.#open('choose');
  }

  /** Forgets everything: the text, the draft and what was reviewed. */
  reset(): void {
    this.#running?.abort();
    this.#running = null;
    this.step = 'choose';
    this.mode = this.startMode;
    this.text = '';
    this.textError = '';
    this.problem = null;
    this.sourceText = '';
    this.review = null;
    this.profile = null;
    this.errors = {};
    this.saveError = '';
  }

  /** Drops the message of a field that is being corrected. */
  clearError(key: string): void {
    delete this.errors[key];
  }

  /** Whether the fields `isMine` picks have no error; the focus goes to the first that has. */
  check(isMine: (errorKey: string) => boolean): boolean {
    if (!this.review || !this.profile) return false;
    this.errors = findReviewErrors(this.review, this.profile);
    const mine = this.#errorsInOrder().find(isMine);
    if (mine) this.view.focusField(mine);
    return !mine;
  }

  /** Saves what was kept. Returns the new profile, or null when something needs attention. */
  async save(): Promise<FullProfile | null> {
    if (!this.review || !this.profile || this.saving) return null;
    this.saveError = '';
    this.errors = findReviewErrors(this.review, this.profile);
    const [firstError] = this.#errorsInOrder();
    if (firstError) {
      this.view.focusField(firstError);
      return null;
    }
    if (this.toSave === 0) {
      this.saveError = 'Escolha pelo menos um item para salvar.';
      return null;
    }
    this.saving = true;
    try {
      const profile = await this.deps.save(buildImportInput(this.review, this.profile));
      this.reset();
      return profile;
    } catch (err) {
      this.saveError = messageOf(err);
      return null;
    } finally {
      this.saving = false;
    }
  }

  /** The keys of the errors, in the order the fields are on the screen. */
  #errorsInOrder(): string[] {
    const review = this.review!;
    const items = [
      ...review.basics,
      ...review.experiences,
      ...review.projects,
      ...review.skillCategories,
      ...review.educations,
      ...review.certifications,
      ...review.languages
    ].map(({ key }) => key);
    const position = (key: string) => items.indexOf(key.split('.')[0]!);
    return Object.keys(this.errors).sort((a, b) => position(a) - position(b));
  }

  #open(step: typeof this.step): void {
    this.step = step;
    this.view.focusStep();
  }

  async #organize(text: string, signal: AbortSignal): Promise<void> {
    this.stage = 'organizing';
    this.sourceText = text;
    const [draft, profile] = await Promise.all([
      this.deps.draft(text, signal),
      this.deps.loadProfile()
    ]);
    signal.throwIfAborted();
    this.profile = profile;
    this.review = buildReview(draft, profile);
    this.errors = findReviewErrors(this.review, profile);
    this.#open('review');
  }

  async #run(
    stage: typeof this.stage,
    work: (signal: AbortSignal) => Promise<void>
  ): Promise<void> {
    const running = new AbortController();
    this.#running = running;
    this.problem = null;
    this.textError = '';
    this.stage = stage;
    this.#open('processing');
    try {
      await work(running.signal);
    } catch (err) {
      if (running.signal.aborted) return;
      // Nothing else of this attempt is needed, such as the draft when the profile failed.
      running.abort();
      this.problem = toImportProblem(err, this.stage);
      this.#open('choose');
    } finally {
      if (this.#running === running) this.#running = null;
    }
  }
}
