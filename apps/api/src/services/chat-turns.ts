import crypto from 'node:crypto';
import type { ChatTurnEvent } from '@contrate-me/shared';
import { HttpError } from '../lib/http-error.js';
import type { ChatEmit } from './chat-service.js';

/** A finished turn stays readable this long, for a page that was reconnecting. */
const KEEP_FINISHED_MS = 10 * 60_000;
/** How long a stop waits for a turn whose start is still on its way. */
const KEEP_EARLY_STOP_MS = 30_000;

interface LiveTurn {
  id: string;
  /** Unknown until a new application stores its first message. */
  applicationId: string | null;
  controller: AbortController;
  events: ChatTurnEvent[];
  finished: boolean;
  /** Settles when the turn ends, however it ends. */
  ended: Promise<void>;
  listeners: Set<ChatEmit>;
}

/**
 * Chat turns in flight. A turn belongs to the server, not to the request that started
 * it: a page that reloads or loses the connection follows it again, and only an
 * explicit stop ends it early.
 */
export class ChatTurns {
  private readonly turns = new Map<string, LiveTurn>();
  /** Stops that arrived before their turn. */
  private readonly earlyStops = new Set<string>();

  /** Starts a turn at once and returns its id. `run` reports every failure as an event. */
  start(
    run: (emit: ChatEmit, signal: AbortSignal) => Promise<void>,
    {
      id = crypto.randomUUID(),
      applicationId = null
    }: { id?: string; applicationId?: string | null }
  ): string {
    if (this.turns.has(id)) throw new HttpError(409, 'Esta mensagem já foi enviada.');
    const turn: LiveTurn = {
      id,
      applicationId,
      controller: new AbortController(),
      events: [],
      finished: false,
      ended: Promise.resolve(),
      listeners: new Set()
    };
    this.turns.set(id, turn);
    if (this.earlyStops.delete(id)) turn.controller.abort();
    const emit: ChatEmit = (event) => {
      const stored: ChatTurnEvent =
        event.type === 'status' ? { ...event, at: new Date().toISOString() } : event;
      if (stored.type === 'message') turn.applicationId ??= stored.message.applicationId;
      turn.events.push(stored);
      turn.listeners.forEach((listener) => listener(stored));
    };
    const finish = () => {
      turn.finished = true;
      setTimeout(() => this.turns.delete(id), KEEP_FINISHED_MS).unref();
    };
    // Nobody may be following, so a rejection here would bring the server down.
    turn.ended = run(emit, turn.controller.signal).then(finish, finish);
    return id;
  }

  /** Sends what already happened in a turn, then what happens until it ends. */
  async follow(id: string, listener: ChatEmit, left: AbortSignal): Promise<void> {
    const turn = this.require(id);
    turn.events.forEach((event) => listener(event));
    if (turn.finished || left.aborted) return;
    turn.listeners.add(listener);
    try {
      await Promise.race([
        turn.ended,
        new Promise<void>((resolve) =>
          left.addEventListener('abort', () => resolve(), { once: true })
        )
      ]);
    } finally {
      turn.listeners.delete(listener);
    }
  }

  require(id: string): LiveTurn {
    const turn = this.turns.get(id);
    if (!turn) throw new HttpError(404, 'Esta resposta já terminou.');
    return turn;
  }

  /** Stops a turn, also one that has not started yet; one that ended is left alone. */
  stop(id: string): void {
    const turn = this.turns.get(id);
    if (turn) {
      turn.controller.abort();
      return;
    }
    this.earlyStops.add(id);
    setTimeout(() => this.earlyStops.delete(id), KEEP_EARLY_STOP_MS).unref();
  }

  /** The turn still working on an application. A stopped one is on its way out. */
  activeFor(applicationId: string): string | undefined {
    return [...this.turns.values()].find(
      (turn) =>
        turn.applicationId === applicationId && !turn.finished && !turn.controller.signal.aborted
    )?.id;
  }

  /** Stops everything and waits for it, so nothing writes to a closed database. */
  async shutdown(): Promise<void> {
    const turns = [...this.turns.values()];
    turns.forEach(({ controller }) => controller.abort());
    await Promise.allSettled(turns.map(({ ended }) => ended));
  }
}
