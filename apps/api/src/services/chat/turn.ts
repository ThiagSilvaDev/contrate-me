import type {
  ChatMessage,
  ChatStage,
  ChatTurnEvent,
  EvidenceQuestion,
  ModelChoice,
  TailoringPlan
} from '@contrate-me/shared';
import type { AppDatabase } from '../../db/client.js';
import type { ApplicationRow } from '../../repositories/application-repository.js';
import * as chatRepo from '../../repositories/chat-repository.js';
import type { NewChatMessage } from '../../repositories/chat-repository.js';
import type { AiClient } from '../ai/index.js';
import type { ApplicationService } from '../application-service.js';
import { rowPlan, rowQuestions, type PlanStore } from './plan-store.js';

export type ChatEmit = (event: ChatTurnEvent) => void;

export interface ChatServiceDeps {
  db: AppDatabase;
  /** Whose applications the chat works on. */
  userId: string;
  ai: AiClient;
  /** The same user's applications. */
  applications: ApplicationService;
  /**
   * Applications with a turn in flight: one turn, restore or edit at a time. Shared by the
   * services of every request; a service alone gets its own.
   */
  active?: Set<string>;
  /** Receives the original error behind each friendly message. */
  logError?: (err: unknown) => void;
}

/** The user stopped the turn: nothing it would still store is kept. */
export class ChatAbortedError extends Error {
  constructor() {
    super('Turno interrompido.');
    this.name = 'ChatAbortedError';
  }
}

/** The user's message behind a turn: what it says and what it points at. */
export interface TurnMessage {
  text: string;
  references: ChatMessage['references'];
  userMessageId?: string;
}

/**
 * One running turn: the application it works on, the model, the stop signal and the
 * stream its messages go to. Commands read and post through it.
 */
export class ChatTurn {
  constructor(
    readonly deps: ChatServiceDeps,
    readonly store: PlanStore,
    readonly applicationId: string,
    readonly model: ModelChoice,
    readonly signal: AbortSignal,
    readonly emit: ChatEmit
  ) {}

  async row(): Promise<ApplicationRow> {
    return await this.store.requireRow(this.applicationId);
  }

  async plan(): Promise<TailoringPlan | null> {
    return rowPlan(await this.row());
  }

  async questions(): Promise<EvidenceQuestion[]> {
    return rowQuestions(await this.row());
  }

  /** Stores a message and streams it. */
  async post(message: NewChatMessage): Promise<ChatMessage> {
    const stored = await chatRepo.insertMessage(this.deps.db, this.applicationId, message);
    this.emit({ type: 'message', message: stored });
    return stored;
  }

  /** Shows what the turn is doing now; a stopped turn ends here. */
  status(stage: ChatStage, message: string): void {
    this.check();
    this.emit({ type: 'status', stage, message });
  }

  /** Ends a turn the user stopped before it stores anything else. */
  check(): void {
    if (this.signal.aborted) throw new ChatAbortedError();
  }
}
