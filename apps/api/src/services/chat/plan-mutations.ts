import {
  applyManualPlanEdit,
  applyPlanVisibility,
  movePlanBullet,
  revertPlanChanges,
  undoneChanges,
  withPlanHeadline,
  type ChatCompareResult,
  type ChatManualEditInput,
  type ChatManualItemsInput,
  type ChatMessage,
  type ChatMutationResult,
  type ChatUndoInput
} from '@contrate-me/shared';
import type { AppDatabase } from '../../db/client.js';
import { HttpError } from '../../lib/http-error.js';
import { plural } from '../../lib/plural.js';
import * as chatRepo from '../../repositories/chat-repository.js';
import { getFullProfile } from '../../repositories/profile-repository.js';
import { basePlan } from '../ai/index.js';
import { listNames, NO_DRAFT_TO_EDIT_MESSAGE, NOTHING_UNDONE_MESSAGE } from './copy.js';
import { rowPlan, type PlanStore } from './plan-store.js';

/**
 * Plan changes the user makes without the AI: restore, undo and manual edits. Each
 * one is a new checkpoint; the caller has checked that no turn is running.
 */

/** Mutations are not streamed: their messages come back in the response. */
const silent = (applicationId: string) => ({ applicationId, emit: () => {} });

/** Puts a checkpoint's plan back as a new checkpoint; later ones stay restorable. */
export function restorePlan(
  db: AppDatabase,
  store: PlanStore,
  id: string,
  checkpointId: string
): ChatMutationResult {
  const current = rowPlan(store.requireRow(id));
  const target = chatRepo.findCheckpoint(db, id, checkpointId);
  const plan = chatRepo.checkpointPlan(db, id, checkpointId);
  if (!target || !plan || !current) {
    throw new HttpError(404, 'Versão não encontrada.');
  }
  const message = store.commitPlan(silent(id), current, plan, {
    origin: 'restore',
    label: `Restaurado: ${target.label}`,
    role: 'note',
    // The label may be the user's own sentence, already ending in punctuation.
    text: `Versão restaurada: ${target.label}${/[.!?…]$/.test(target.label) ? '' : '.'}`,
    leadingCards: [{ kind: 'restore', restoredCheckpointId: target.id, label: target.label }]
  });
  return store.mutationResult(id, [message]);
}

/**
 * Undoes changes of one message on top of the current plan, as a new checkpoint. Items
 * that changed again later stay as they are.
 */
export function undoChanges(
  db: AppDatabase,
  store: PlanStore,
  id: string,
  { messageId, changeIndexes }: ChatUndoInput
): ChatMutationResult {
  const profile = getFullProfile(db);
  const { basics } = profile;
  const messages = chatRepo.listMessages(db, id);
  const card = messages
    .find((message) => message.id === messageId)
    ?.cards.find((item) => item.kind === 'changes');
  if (!card) throw new HttpError(404, 'Alteração não encontrada.');

  // Nothing comes before the first draft: its changes go back to the Master Profile.
  const firstDraft = card.draft && !card.beforeCheckpointId;
  if (firstDraft && !changeIndexes) {
    throw new HttpError(400, 'Escolha quais alterações do primeiro rascunho você quer desfazer.');
  }
  const before = firstDraft
    ? basePlan(profile)
    : card.beforeCheckpointId && chatRepo.checkpointPlan(db, id, card.beforeCheckpointId);
  const after = chatRepo.checkpointPlan(db, id, card.checkpointId);
  const current = rowPlan(store.requireRow(id));
  if (!before || !after || !current) throw new HttpError(404, 'Versão não encontrada.');

  const undone = undoneChanges(messages).get(messageId);
  const wanted = card.changes.filter(
    (_change, index) => !undone?.has(index) && (changeIndexes?.includes(index) ?? true)
  );
  if (!wanted.length) throw new HttpError(409, 'Essas alterações já foram desfeitas.');
  const { plan, reverted, kept } = revertPlanChanges(
    withPlanHeadline(current, basics),
    withPlanHeadline(before, basics),
    withPlanHeadline(after, basics),
    wanted
  );
  if (!reverted.length) throw new HttpError(409, NOTHING_UNDONE_MESSAGE);

  const what =
    reverted.length === 1 ? reverted[0]!.label : plural(reverted.length, 'alteração', 'alterações');
  const keptLabels = [...new Set(kept.map(({ label }) => label))];
  const stayed = keptLabels.length
    ? ` Ficou como está, porque mudou depois: ${listNames(keptLabels)}.`
    : '';
  const message = store.storePlan(
    silent(id),
    plan,
    { origin: 'undo', label: `Desfeito: ${what}`, changeCount: reverted.length },
    ({ checkpointId }) => ({
      role: 'note',
      text: `Você desfez: ${what}.${stayed}`,
      cards: [
        {
          kind: 'undo',
          messageId,
          changeIndexes: reverted.map((change) => card.changes.indexOf(change)),
          kept: keptLabels,
          checkpointId
        }
      ]
    })
  );
  return store.mutationResult(id, [message]);
}

/** What changed from one stored version to another. */
export function compareCheckpoints(
  db: AppDatabase,
  store: PlanStore,
  id: string,
  from: string,
  to: string
): ChatCompareResult {
  const before = chatRepo.checkpointPlan(db, id, from);
  const after = chatRepo.checkpointPlan(db, id, to);
  if (!before || !after) throw new HttpError(404, 'Versão não encontrada.');
  return { changes: store.planChanges(id, before, after) };
}

/** A quick text fix from the preview, checkpointed like any other change. */
export function manualEdit(
  db: AppDatabase,
  store: PlanStore,
  id: string,
  input: ChatManualEditInput
): ChatMutationResult {
  const stored = rowPlan(store.requireRow(id));
  if (!stored) throw new HttpError(400, NO_DRAFT_TO_EDIT_MESSAGE);
  // Plans saved before the headline item show the profile headline, editable here too.
  const profile = getFullProfile(db);
  const current = withPlanHeadline(stored, profile.basics);
  const next = applyManualPlanEdit(current, input.itemId, input.text);
  if (!next) throw new HttpError(404, 'Item não encontrado no currículo.');
  const changes = store.planChanges(id, current, next);
  if (!changes.length) return store.mutationResult(id, []);
  const label = changes[0]!.label;
  const message: ChatMessage = store.commitPlan(silent(id), current, next, {
    origin: 'manual',
    label: `Edição manual: ${label}`,
    role: 'note',
    text: `Você editou ${label}.`
  });
  return store.mutationResult(id, [message]);
}

/** Shows, hides or moves items without the AI, as one version. */
export function manualItems(
  db: AppDatabase,
  store: PlanStore,
  id: string,
  input: ChatManualItemsInput
): ChatMutationResult {
  const stored = rowPlan(store.requireRow(id));
  if (!stored) throw new HttpError(400, NO_DRAFT_TO_EDIT_MESSAGE);
  const profile = getFullProfile(db);
  const current = withPlanHeadline(stored, profile.basics);
  const next =
    'move' in input
      ? movePlanBullet(current, input.move.itemId, input.move.direction)
      : applyPlanVisibility(current, profile, input.visibility);
  if (!next) throw new HttpError(404, 'Item não encontrado no currículo.');
  const changes = store.planChanges(id, current, next);
  if (!changes.length) return store.mutationResult(id, []);
  const what = changes.length === 1 ? changes[0]!.label : plural(changes.length, 'item', 'itens');
  const message = store.commitPlan(silent(id), current, next, {
    origin: 'manual',
    label: 'move' in input ? `Ordem manual: ${what}` : `Seleção manual: ${what}`,
    role: 'note',
    text:
      'move' in input
        ? `Você mudou a ordem dos tópicos em ${what}.`
        : `Você escolheu o que aparece no currículo: ${what}.`
  });
  return store.mutationResult(id, [message]);
}
