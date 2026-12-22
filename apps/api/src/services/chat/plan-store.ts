import {
  diffPlans,
  withPlanHeadline,
  type ChatCard,
  type ChatMessage,
  type ChatMutationResult,
  type EvidenceQuestion,
  type FullProfile,
  type PlanChange,
  type RejectedChange,
  type TailoringPlan
} from '@contrate-me/shared';
import type { AppDatabase } from '../../db/client.js';
import { withTransaction } from '../../db/transaction.js';
import { HttpError } from '../../lib/http-error.js';
import * as applicationRepo from '../../repositories/application-repository.js';
import type { ApplicationRow } from '../../repositories/application-repository.js';
import * as chatRepo from '../../repositories/chat-repository.js';
import type { NewChatMessage, NewCheckpoint } from '../../repositories/chat-repository.js';
import { getFullProfile } from '../../repositories/profile-repository.js';
import type { ApplicationService } from '../application-service.js';
import { PLAN_CHANGED_MESSAGE } from './copy.js';
import type { ChatEmit } from './turn.js';

/** Where a stored plan's message goes: a running turn streams it, a mutation returns it. */
export interface PlanTarget {
  applicationId: string;
  emit: ChatEmit;
}

export interface StorePlanOptions {
  /** Writes the plan columns; defaults to saving the plan alone. */
  save?: () => Promise<void>;
  /**
   * The plan JSON the AI worked on. When given, the write is refused (409, retryable)
   * if the stored plan differs, checked inside the same transaction as the write.
   */
  basedOn?: string | null;
}

export interface CommitPlanOptions {
  origin: 'ai' | 'manual' | 'restore';
  label: string;
  role: 'assistant' | 'note';
  text: string;
  rejected?: RejectedChange[];
  leadingCards?: ChatCard[];
  extraCards?: ChatCard[];
  basedOn?: string | null;
}

export function rowPlan(row: ApplicationRow): TailoringPlan | null {
  return applicationRepo.parseJsonOrNull<TailoringPlan>(row.tailoringPlanJson);
}

export function rowQuestions(row: ApplicationRow): EvidenceQuestion[] {
  return applicationRepo.parseEvidenceQuestions(row.evidenceQuestionsJson)?.questions ?? [];
}

/**
 * Reads an application for the chat and stores every plan change with its checkpoint
 * and the message that announces it, all or nothing.
 */
export class PlanStore {
  constructor(
    private readonly deps: { db: AppDatabase; userId: string; applications: ApplicationService }
  ) {}

  /** The Master Profile of the application's owner. */
  async profile(): Promise<FullProfile> {
    return await getFullProfile(this.deps.db, this.deps.userId);
  }

  async requireRow(id: string): Promise<ApplicationRow> {
    const row = await applicationRepo.findById(this.deps.db, this.deps.userId, id);
    if (!row) throw new HttpError(404, 'Candidatura não encontrada');
    return row;
  }

  /** Applications drafted before the chat get their current plan as the first checkpoint. */
  async ensureInitialCheckpoint(id: string): Promise<void> {
    const { db, userId } = this.deps;
    if (await chatRepo.latestCheckpoint(db, id)) return;
    await withTransaction(db, async () => {
      // Locked, so two requests opening the chat at once store one checkpoint, not two.
      const row = await applicationRepo.findByIdForUpdate(db, userId, id);
      if (!row) throw new HttpError(404, 'Candidatura não encontrada');
      const plan = rowPlan(row);
      if (!plan || (await chatRepo.latestCheckpoint(db, id))) return;
      await chatRepo.insertCheckpoint(db, id, {
        origin: 'initial',
        label: 'Versão salva antes do chat',
        changeCount: 0,
        plan
      });
    });
  }

  /** What the résumé shows differently. Plans older than the headline item get theirs first. */
  async planChanges(
    id: string,
    before: TailoringPlan,
    after: TailoringPlan
  ): Promise<PlanChange[]> {
    const profile = await this.profile();
    return diffPlans(
      withPlanHeadline(before, profile.basics),
      withPlanHeadline(after, profile.basics),
      profile,
      rowQuestions(await this.requireRow(id))
    );
  }

  /** Stores a plan, its checkpoint and the message that announces it, all or nothing. */
  async storePlan(
    target: PlanTarget,
    plan: TailoringPlan,
    checkpoint: Pick<NewCheckpoint, 'origin' | 'label' | 'changeCount'>,
    announce: (ids: { beforeCheckpointId: string | null; checkpointId: string }) => NewChatMessage,
    { save, basedOn }: StorePlanOptions = {}
  ): Promise<ChatMessage> {
    const { db, userId, applications } = this.deps;
    const id = target.applicationId;
    const message = await withTransaction(db, async () => {
      // The row stays locked until the commit, so nothing writes between the check and the write.
      const row = await applicationRepo.findByIdForUpdate(db, userId, id);
      if (!row) throw new HttpError(404, 'Candidatura não encontrada');
      // The AI worked on a copy: what changed in the meantime is never overwritten.
      if (basedOn !== undefined && row.tailoringPlanJson !== basedOn) {
        throw new HttpError(409, PLAN_CHANGED_MESSAGE, { retryable: true });
      }
      const before = await chatRepo.latestCheckpoint(db, id);
      if (save) await save();
      else await applications.saveTailoringPlan(id, plan);
      const { id: checkpointId } = await chatRepo.insertCheckpoint(db, id, { ...checkpoint, plan });
      const stored = await chatRepo.insertMessage(
        db,
        id,
        announce({ beforeCheckpointId: before?.id ?? null, checkpointId })
      );
      await chatRepo.linkCheckpointMessage(db, checkpointId, stored.id);
      return stored;
    });
    target.emit({ type: 'message', message });
    return message;
  }

  /** Stores a new plan with a message that shows its changes. */
  async commitPlan(
    target: PlanTarget,
    current: TailoringPlan,
    next: TailoringPlan,
    options: CommitPlanOptions
  ): Promise<ChatMessage> {
    const changes = await this.planChanges(target.applicationId, current, next);
    return this.storePlan(
      target,
      next,
      { origin: options.origin, label: options.label, changeCount: changes.length },
      (checkpoints) => ({
        role: options.role,
        text: options.text,
        cards: [
          ...(options.leadingCards ?? []),
          {
            kind: 'changes',
            ...checkpoints,
            draft: false,
            changes,
            rejected: options.rejected ?? []
          },
          ...(options.extraCards ?? [])
        ]
      }),
      { basedOn: options.basedOn }
    );
  }

  async mutationResult(id: string, messages: ChatMessage[]): Promise<ChatMutationResult> {
    return {
      application: await this.deps.applications.getById(id),
      messages,
      checkpoints: await chatRepo.listCheckpoints(this.deps.db, id)
    };
  }
}
