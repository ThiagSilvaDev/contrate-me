import crypto from 'node:crypto';
import type { ChatTurnEvent } from '@contrate-me/shared';
import { HttpError } from '../../lib/http-error.js';
import type { ChatEmit } from './turn.js';

/** A finished turn stays readable this long, for a page that was reconnecting. */
const KEEP_FINISHED_MS = 10 * 60_000;
/** How long a stop waits for a turn whose start is still on its way. */
const KEEP_EARLY_STOP_MS = 30_000;

interface LiveTurn {
  id: string;
  userId: string;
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
 * explicit stop ends it early. The page picks the id, so turns are kept per user: an id
 * of someone else's turn is simply unknown, and using it does not collide with theirs.
 */
export class ChatTurns {
  private readonly turns = new Map<string, LiveTurn>();
  /** Stops that arrived before their turn. */
  private readonly earlyStops = new Set<string>();
  /** The server is stopping, which cuts the turns that were running. */
  closing = false;

  private key(userId: string, id: string): string {
    return `${userId}:${id}`;
  }

  /** Starts a turn at once and returns its id. `run` reports every failure as an event. */
  start(
    userId: string,
    run: (emit: ChatEmit, signal: AbortSignal) => Promise<void>,
    {
      id = crypto.randomUUID(),
      applicationId = null
    }: { id?: string; applicationId?: string | null }
  ): string {
    const key = this.key(userId, id);
    if (this.turns.has(key)) throw new HttpError(409, 'Esta mensagem já foi enviada.');
    const turn: LiveTurn = {
      id,
      userId,
      applicationId,
      controller: new AbortController(),
      events: [],
      finished: false,
      ended: Promise.resolve(),
      listeners: new Set()
    };
    this.turns.set(key, turn);
    if (this.earlyStops.delete(key)) turn.controller.abort();
    const emit: ChatEmit = (event) => {
      const stored: ChatTurnEvent =
        event.type === 'status' ? { ...event, at: new Date().toISOString() } : event;
      if (stored.type === 'message') turn.applicationId ??= stored.message.applicationId;
      turn.events.push(stored);
      turn.listeners.forEach((listener) => listener(stored));
    };
    const finish = () => {
      turn.finished = true;
      setTimeout(() => this.turns.delete(key), KEEP_FINISHED_MS).unref();
    };
    // Nobody may be following, so a rejection here would bring the server down.
    turn.ended = run(emit, turn.controller.signal).then(finish, finish);
    return id;
  }

  /** Sends what already happened in a turn, then what happens until it ends. */
  async follow(userId: string, id: string, listener: ChatEmit, left: AbortSignal): Promise<void> {
    const turn = this.require(userId, id);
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

  require(userId: string, id: string): LiveTurn {
    const turn = this.turns.get(this.key(userId, id));
    if (!turn) throw new HttpError(404, 'Esta resposta já terminou.');
    return turn;
  }

  /** Stops a turn, also one that has not started yet; one that ended is left alone. */
  stop(userId: string, id: string): void {
    const key = this.key(userId, id);
    const turn = this.turns.get(key);
    if (turn) {
      turn.controller.abort();
      return;
    }
    this.earlyStops.add(key);
    setTimeout(() => this.earlyStops.delete(key), KEEP_EARLY_STOP_MS).unref();
  }

  /** The turn still working on an application. A stopped one is on its way out. */
  activeFor(userId: string, applicationId: string): string | undefined {
    return [...this.turns.values()].find(
      (turn) =>
        turn.userId === userId &&
        turn.applicationId === applicationId &&
        !turn.finished &&
        !turn.controller.signal.aborted
    )?.id;
  }

  /** Stops every turn of someone who lost access; resolves when nothing of theirs runs. */
  async stopAllOf(userId: string): Promise<void> {
    const turns = [...this.turns.values()].filter((turn) => turn.userId === userId);
    turns.forEach(({ controller }) => controller.abort());
    await Promise.all(turns.map(({ ended }) => ended));
  }

  /** Stops everything and waits for it, so nothing writes to a closed database. */
  async shutdown(): Promise<void> {
    this.closing = true;
    const turns = [...this.turns.values()];
    turns.forEach(({ controller }) => controller.abort());
    await Promise.allSettled(turns.map(({ ended }) => ended));
  }
}
