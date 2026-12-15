import { normalizeLookupKey, type EvidenceQuestion } from '@contrate-me/shared';
import type { Evidence, ProjectedProfile } from './evidence-guard.js';

/**
 * Answers the candidate gave to evidence questions in the chat. They are the
 * candidate's own statements for this application, so rewrites may cite them,
 * under the same guard as profile facts. They reach the Master Profile only
 * through the explicit "add to profile" action.
 */
export interface CandidateAnswer {
  id: string;
  recordId?: string;
  question: string;
  answer: string;
}

/**
 * Answers the model picked out of the user's message, kept only as the user's own
 * words: an extracted answer the message does not contain (a paraphrase, or a
 * claim the model made up) is replaced by the whole message.
 */
export function groundAnswers(
  answers: { questionId: string; answer: string }[],
  message: string
): { questionId: string; answer: string }[] {
  // Words only: punctuation and case never decide whether the user said it.
  const words = (text: string) =>
    ` ${normalizeLookupKey(text)
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()} `;
  const said = words(message);
  // A corrected retry repeats answers: the last one per question wins.
  const latest = new Map(answers.map(({ questionId, answer }) => [questionId, answer]));
  return [...latest].map(([questionId, answer]) => ({
    questionId,
    answer: words(answer).trim() && said.includes(words(answer)) ? answer : message.trim()
  }));
}

/** Answered questions, with answers just given in this turn taking precedence. */
export function candidateAnswers(
  questions: EvidenceQuestion[],
  fresh: { questionId: string; answer: string }[] = []
): CandidateAnswer[] {
  const latest = new Map(
    fresh
      .filter(({ answer }) => answer.trim())
      .map(({ questionId, answer }) => [questionId, answer])
  );
  return questions.flatMap(({ id, recordId, question, answer }) => {
    const text = (latest.get(id) ?? answer).trim();
    return text ? [{ id, ...(recordId ? { recordId } : {}), question, answer: text }] : [];
  });
}

/**
 * The profile the guard checks, with each answer added as a source: answers about
 * a record join that record (its bullets may cite them), the others are general
 * evidence that only the summary and the headline may cite.
 */
export function withAnswerEvidence(
  profile: ProjectedProfile,
  answers: CandidateAnswer[]
): { profile: ProjectedProfile; general: Evidence[] } {
  if (!answers.length) return { profile, general: [] };
  const byRecord = new Map<string, CandidateAnswer[]>();
  const general: Evidence[] = [];
  const recordIds = new Set([...profile.experiences, ...profile.projects].map(({ id }) => id));
  for (const answer of answers) {
    if (answer.recordId && recordIds.has(answer.recordId)) {
      byRecord.set(answer.recordId, [...(byRecord.get(answer.recordId) ?? []), answer]);
    } else {
      general.push({ id: answer.id, text: answer.answer });
    }
  }
  const extend = <R extends { id: string; bullets: { id: string; content: string }[] }>(
    record: R
  ): R => ({
    ...record,
    bullets: [
      ...record.bullets,
      ...(byRecord.get(record.id) ?? []).map(({ id, answer }) => ({ id, content: answer }))
    ]
  });
  return {
    profile: {
      ...profile,
      experiences: profile.experiences.map(extend),
      projects: profile.projects.map(extend)
    },
    general
  };
}

/** The payload field, present only when there are answers. */
export function candidateAnswersField(answers: CandidateAnswer[]) {
  return answers.length ? { candidateAnswers: answers } : {};
}
