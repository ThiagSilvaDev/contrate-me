import type { ChatStage, ModelChoice } from '@contrate-me/shared';

/**
 * How long each stage took last time on this browser, so a wait can say what to
 * expect. It depends on the model and its thinking level, so each pair has its own.
 */
const STORAGE_KEY = 'chat-stage-seconds';

type Durations = Record<string, number>;

const keyOf = (stage: ChatStage, { model, reasoning }: ModelChoice) =>
  `${stage}:${model}:${reasoning}`;

function read(): Durations {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return stored && typeof stored === 'object' ? (stored as Durations) : {};
  } catch {
    return {};
  }
}

export function rememberStage(stage: ChatStage, choice: ModelChoice, seconds: number): void {
  try {
    const next = { ...read(), [keyOf(stage, choice)]: Math.round(seconds) };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private windows may refuse storage: the wait just goes without an estimate.
  }
}

/** Seconds the stage took last time; null when unknown or too short to mention. */
export function expectedSeconds(stage: ChatStage, choice: ModelChoice): number | null {
  const seconds = read()[keyOf(stage, choice)];
  return typeof seconds === 'number' && seconds >= 5 ? seconds : null;
}

export function formatSeconds(seconds: number): string {
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole} s`;
  const rest = whole % 60;
  return rest ? `${Math.floor(whole / 60)} min ${rest} s` : `${whole / 60} min`;
}
