import {
  MAX_WRITING_ANSWERS,
  MAX_WRITING_BULLETS,
  NOTHING_TO_IMPROVE_MESSAGE,
  normalizeLookupKey,
  PROVIDER_LABELS,
  type BulletSuggestions,
  type ImproveBulletsInput,
  type WritingRecord
} from '@vitfolio/shared';
import { api, ApiError } from '$lib/api/index.js';
import { appState } from '$lib/app-state.svelte.js';
import { session } from '$lib/session.svelte.js';

type WithoutBullets<R> = R extends unknown ? Omit<R, 'bullets'> : never;

/** The fields of the record being edited, as the form shows them now. */
export type WritingContext = WithoutBullets<WritingRecord>;

/** A bullet of the editor's draft. */
export interface WritableBullet {
  content: string;
}

/** What the writer reads and changes in the editor. */
export interface BulletWriterView {
  context: () => WritingContext;
  bullets: () => readonly WritableBullet[];
  add: (text: string) => void;
  focusNotes: () => void;
}

/** A suggestion waiting for the person's decision. */
export class PendingSuggestion {
  /** Starts as the AI's text and is the person's to change. */
  text = $state('');
  error = $state('');
  /** What the bullet says today; empty for a new one. */
  readonly original: string;

  constructor(
    readonly id: number,
    /** The bullet it rewrites, or null for a new one. */
    readonly bullet: WritableBullet | null,
    private readonly proposed: string,
    readonly reason: string
  ) {
    this.text = proposed;
    this.original = bullet?.content.trim() ?? '';
  }

  get edited(): boolean {
    return this.text !== this.proposed;
  }

  /** Whether the bullet still says what it said when the AI read it. */
  isCurrent(bullets: readonly WritableBullet[]): boolean {
    return (
      !this.bullet ||
      (bullets.includes(this.bullet) && this.bullet.content.trim() === this.original)
    );
  }
}

export interface WriterQuestion {
  question: string;
  why: string;
  answer: string;
}

export interface WriterError {
  message: string;
  retryable: boolean;
}

/** Names a bullet in one request; the answer says which bullet a rewrite is for. */
const bulletKey = (index: number) => `b${index + 1}`;

/** Failures that asking again does not solve. */
const FINAL_CODES = ['BUDGET_EXCEEDED', 'MISSING_API_KEY', 'PROMPT_TOO_LARGE'];

function describeFailure(err: unknown): WriterError {
  if (!(err instanceof ApiError)) {
    return { message: 'Algo deu errado por aqui. Tente de novo.', retryable: true };
  }
  const final = err.status === 400 || (err.code !== undefined && FINAL_CODES.includes(err.code));
  return { message: err.message, retryable: !final };
}

/**
 * The "Melhorar com IA" panel of one experience or project editor. It asks for suggestions
 * and applies the ones the person takes to the editor's draft; saving stays with the editor.
 * What the person typed lives as long as the editor, so closing the panel loses nothing, and
 * the page asks before closing an editor that has some of it (see `typed-text.ts`).
 */
export class BulletWriter {
  open = $state(false);
  notes = $state('');
  notesError = $state('');
  loading = $state(false);
  error = $state<WriterError | null>(null);
  suggestions = $state<PendingSuggestion[]>([]);
  /** Answered questions stay, because their answers are facts for every later round. */
  questions = $state<WriterQuestion[]>([]);
  /** The AI answered since the panel opened. */
  answered = $state(false);
  /** Suggestions taken since that answer. */
  used = $state(0);

  /** Why the AI cannot run; null when it can. */
  readonly blockedReason = $derived.by(() => {
    const { settings } = appState;
    const missing = settings ? appState.missingKeys(settings.defaultModel) : [];
    if (!missing.length) return null;
    const names = missing.map((provider) => PROVIDER_LABELS[provider]).join(' e ');
    return session.isAdmin
      ? `Falta a chave da API (${names}) no servidor. Defina a chave no ambiente ou escolha outro modelo em Configurações.`
      : `Falta a chave da API (${names}). Escolha outro modelo em Configurações ou fale com quem administra o app.`;
  });

  /** Text that lives only here: notes, answers and edited suggestions the draft does not have. */
  readonly hasTypedText = $derived(
    this.notes.trim() !== '' ||
      this.questions.some(({ answer }) => answer.trim()) ||
      this.suggestions.some(({ edited }) => edited)
  );

  readonly #view: BulletWriterView;
  #request: AbortController | null = null;
  #lastId = 0;

  constructor(view: BulletWriterView) {
    this.#view = view;
  }

  openPanel(): void {
    if (this.blockedReason) return;
    // The person may have changed the bullets while the panel was closed.
    const bullets = this.#view.bullets();
    this.suggestions = this.suggestions.filter((item) => item.isCurrent(bullets));
    this.answered = this.suggestions.length > 0;
    this.used = 0;
    this.error = null;
    this.notesError = '';
    this.open = true;
  }

  /** Closing gives up on a request that is running: its answer would arrive for nobody. */
  close(): void {
    this.cancel();
    this.open = false;
  }

  cancel(): void {
    this.#request?.abort();
    this.#request = null;
    this.loading = false;
  }

  async ask(): Promise<void> {
    if (this.loading || this.blockedReason) return;
    const { payload, sent } = this.#collect();
    if (!payload.record.bullets.length && !payload.notes && !payload.answers.length) {
      this.notesError = NOTHING_TO_IMPROVE_MESSAGE;
      this.#view.focusNotes();
      return;
    }
    const request = new AbortController();
    this.#request = request;
    this.notesError = '';
    this.error = null;
    this.loading = true;
    try {
      const result = await api.improveBullets(payload, request.signal);
      if (this.#request !== request) return;
      if (JSON.stringify(this.#collect().payload.record) === JSON.stringify(payload.record)) {
        this.#show(result, sent);
      } else {
        this.error = {
          message: 'O texto mudou enquanto a IA escrevia. Peça as sugestões de novo.',
          retryable: true
        };
      }
    } catch (err) {
      // Cancelled or closed: the person already moved on.
      if (this.#request === request) this.error = describeFailure(err);
    } finally {
      if (this.#request === request) {
        this.#request = null;
        this.loading = false;
      }
    }
  }

  /** Puts a suggestion in the draft. Returns false when its text was erased. */
  accept(suggestion: PendingSuggestion): boolean {
    if (this.loading) return false;
    const text = suggestion.text.trim();
    if (!text) {
      suggestion.error = 'Escreva o texto ou descarte a sugestão.';
      return false;
    }
    if (suggestion.bullet && suggestion.isCurrent(this.#view.bullets())) {
      suggestion.bullet.content = text;
    } else {
      this.#view.add(text);
    }
    this.used++;
    this.discard(suggestion);
    return true;
  }

  acceptAll(): void {
    for (const suggestion of [...this.suggestions]) this.accept(suggestion);
  }

  discard(suggestion: PendingSuggestion): void {
    this.suggestions = this.suggestions.filter((item) => item !== suggestion);
  }

  /** The request for the draft as it is now, and the bullets it carries, in key order. */
  #collect(): { payload: ImproveBulletsInput; sent: WritableBullet[] } {
    const sent = this.#view
      .bullets()
      .filter(({ content }) => content.trim())
      .slice(0, MAX_WRITING_BULLETS);
    const bullets = sent.map(({ content }, index) => ({
      key: bulletKey(index),
      content: content.trim()
    }));
    return {
      sent,
      payload: {
        record: { ...this.#view.context(), bullets },
        notes: this.notes.trim(),
        answers: this.questions.flatMap(({ question, answer }) =>
          answer.trim() ? [{ question, answer: answer.trim() }] : []
        )
      }
    };
  }

  #show(result: BulletSuggestions, sent: readonly WritableBullet[]): void {
    // A new round replaces what is still undecided, except texts the person worked on.
    const kept = this.suggestions.filter(({ edited }) => edited);
    const fresh = result.suggestions.flatMap(({ bulletKey: key, text, reason }) => {
      const bullet = key === undefined ? null : sent.find((_, index) => bulletKey(index) === key);
      if (bullet === undefined) return [];
      if (bullet && kept.some((item) => item.bullet === bullet)) return [];
      return [new PendingSuggestion(++this.#lastId, bullet, text, reason)];
    });
    this.suggestions = [...kept, ...fresh];

    const facts = this.questions.filter(({ answer }) => answer.trim());
    const known = facts.map(({ question }) => normalizeLookupKey(question));
    const asked = result.questions.filter(
      ({ question }) => !known.includes(normalizeLookupKey(question))
    );
    this.questions = [...facts, ...asked.map((item) => ({ ...item, answer: '' }))].slice(
      0,
      MAX_WRITING_ANSWERS
    );
    this.answered = true;
    this.used = 0;
  }
}
