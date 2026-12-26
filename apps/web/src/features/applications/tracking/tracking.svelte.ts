import { SvelteSet } from 'svelte/reactivity';
import {
  EMPTY_TRACKING,
  type ApplicationTracking,
  type ApplicationTrackingInput,
  type ApplicationTrackingStatus,
  type NextAction
} from '@vitfolio/shared';
import { appState } from '$lib/app-state.svelte.js';
import { applicationPath } from '$lib/paths.js';
import { router } from '$lib/router.svelte.js';
import { toast } from '$lib/toast.svelte.js';
import { setPendingChatAction } from '../../chat/state/chat-launch.js';
import type { TrackedApplication } from './next-actions.js';
import { registeredText, type TrackingView } from './tracking-news.js';

/** The message that offers to undo the last change. One at a time: undoing goes back only one step. */
let undoToast: string | number | undefined;

/**
 * Registers what happened to sent applications, for the pages that list or show them: asks
 * what is missing in a dialog, says what comes next and offers to take each change back.
 */
export class TrackingController {
  readonly #onChange: ((id: string, tracking: ApplicationTracking) => void) | undefined;
  readonly #saving = new SvelteSet<string>();

  /** The application the dialog is about, kept while it closes. */
  item = $state.raw<TrackedApplication | null>(null);
  view = $state<TrackingView>('news');
  open = $state(false);

  constructor(onChange?: (id: string, tracking: ApplicationTracking) => void) {
    this.#onChange = onChange;
  }

  isSaving(id: string): boolean {
    return this.#saving.has(id);
  }

  show(item: TrackedApplication, view: TrackingView): void {
    this.item = item;
    this.view = view;
    this.open = true;
  }

  /** Does what a next action is for: asks, registers or opens the conversation. */
  async run({ kind, item }: NextAction<TrackedApplication>): Promise<void> {
    switch (kind) {
      case 'submit':
        await this.register(item, { status: 'submitted' });
        break;
      case 'follow-up':
        this.show(item, 'follow-up');
        break;
      case 'interview-follow-up':
      case 'check-in':
        this.show(item, 'news');
        break;
      case 'interview':
        setPendingChatAction(item.id, 'interview');
        await router.navigate(applicationPath(item.id));
        break;
      case 'review':
      case 'generate':
        await router.navigate(applicationPath(item.id));
    }
  }

  /** Moves to a status from a menu. An interview has a date to ask for first. */
  async choose(item: TrackedApplication, status: ApplicationTrackingStatus): Promise<void> {
    if (status === 'interview') this.show(item, 'interview');
    else await this.register(item, { status });
  }

  /** Saves a change; false when it could not be saved, with the reason already shown. */
  async register(item: TrackedApplication, input: ApplicationTrackingInput): Promise<boolean> {
    // An API older than some of the dates leaves them out, and they are needed to go back.
    const before = { ...EMPTY_TRACKING, ...item.tracking };
    const tracking = await this.#save(item.id, () =>
      appState.updateApplicationTracking(item.id, input)
    );
    if (!tracking) return false;
    this.open = false;
    const { title, next } = registeredText({ ...item, tracking }, input);
    undoToast = toast.withAction(
      title,
      'success',
      { label: 'Desfazer', onClick: () => void this.#undo(item.id, before) },
      next
    );
    return true;
  }

  async #undo(id: string, before: ApplicationTracking): Promise<void> {
    if (await this.#save(id, () => appState.restoreApplicationTracking(id, before))) {
      toast.success('Mudança desfeita.');
    }
  }

  async #save(
    id: string,
    request: () => Promise<ApplicationTracking>
  ): Promise<ApplicationTracking | null> {
    if (this.#saving.has(id)) return null;
    this.#saving.add(id);
    if (undoToast !== undefined) toast.dismiss(undoToast);
    undoToast = undefined;
    try {
      const tracking = await request();
      this.#onChange?.(id, tracking);
      return tracking;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível salvar a mudança.');
      return null;
    } finally {
      this.#saving.delete(id);
    }
  }
}
