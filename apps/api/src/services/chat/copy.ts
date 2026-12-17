import type { ChatAnswer, EvidenceQuestion, FitAssessment, PlanChange } from '@contrate-me/shared';
import { plural } from '../../lib/plural.js';
import type { RewriteRejection } from '../ai/index.js';

/** The pt-BR text the chat shows: messages, status lines and errors. */

/** What a button command shows as the user's message. */
export const COMMAND_TEXT = {
  proceed: 'Pode seguir.',
  generate: 'Gerar Word e PDF.',
  reassess: 'Refazer o diagnóstico.',
  ask_questions: 'Buscar novas perguntas.',
  reanalyze: 'Atualizei o texto da vaga.',
  add_evidence: 'Tenho experiência com um requisito.'
} as const;

/** The status line shown while each stage runs. */
export const STATUS = {
  readingUrl: 'Lendo a vaga no link…',
  analyzing: 'Analisando a vaga…',
  analyzingNewText: 'Analisando o novo texto da vaga…',
  assessing: 'Comparando a vaga com o seu Perfil mestre…',
  reassessing: 'Refazendo o diagnóstico…',
  questions: 'Procurando o que vale perguntar a você…',
  drafting: 'Escrevendo o rascunho do currículo…',
  generating: 'Gerando o Word e o PDF…',
  editing: 'Ajustando o currículo…',
  thinking: 'Pensando…',
  polishing: 'Transformando suas respostas em sugestões para o perfil…'
} as const;

/** What the model is asked when evidence answers arrive after the first draft. */
export const USE_ANSWERS_INSTRUCTION =
  'Use estas respostas no currículo, onde elas fortalecerem a candidatura. Elas substituem respostas anteriores às mesmas perguntas:';

export const BUSY_MESSAGE =
  'A IA ainda está respondendo nesta candidatura. Aguarde ou pare a resposta.';

export const NO_DRAFT_MESSAGE = 'Ainda não há um rascunho do currículo.';

export const NO_DRAFT_TO_EDIT_MESSAGE = 'Ainda não há um rascunho para editar.';

export const DIAGNOSIS_CHANGED_MESSAGE = 'O diagnóstico mudou. Abra a aba Vaga e tente de novo.';

export const STALE_QUESTIONS_MESSAGE =
  'Estas perguntas foram substituídas por outras. Responda às perguntas mais recentes da conversa.';

export const PLAN_CHANGED_MESSAGE =
  'O currículo mudou enquanto a IA trabalhava. Nada foi substituído; tente de novo.';

export const NOTHING_UNDONE_MESSAGE =
  'Este trecho mudou depois. Edite-o direto no currículo ou restaure uma versão no Histórico.';

export const DRAFT_READY_MESSAGE = 'O rascunho já está pronto. Peça os ajustes que quiser.';

export const NO_MORE_QUESTIONS_MESSAGE =
  'Não encontrei mais perguntas úteis: o perfil já cobre o que a vaga pede ou o que falta não depende de você contar algo novo.';

export const NOTHING_APPLIED_NOTE = 'Nenhuma alteração foi aplicada ao currículo.';

/** Introduces the profile suggestion cards that follow a message. */
export const ADD_SUGGESTIONS_PROMPT = 'Se quiser, adicione:';

/** Introduces the evidence questions card, before or after the first draft. */
export function questionsIntro(drafted: boolean): string {
  return drafted
    ? 'Encontrei algumas perguntas que ainda podem fortalecer o currículo. Responda as que quiser.'
    : 'Antes do rascunho, algumas perguntas que podem fortalecer o currículo. Responda as que quiser, ou siga sem responder.';
}

/** Answers kept without a Master Profile suggestion, because polishing them failed. */
export function unpolishedNote(count: number): string {
  return count === 1
    ? 'A sua resposta foi guardada para este currículo, mas não consegui montar a sugestão para o Perfil mestre.'
    : `${count} respostas foram guardadas para este currículo, mas não consegui montar as sugestões para o Perfil mestre.`;
}

/** Each answered question with its answer, as the chat shows it. */
export function answersText(questions: EvidenceQuestion[], answers: ChatAnswer[]): string {
  const byId = new Map(questions.map(({ id, question }) => [id, question]));
  return answers
    .flatMap(({ questionId, answer }) => {
      const question = byId.get(questionId);
      return question ? [`${question}\n${answer}`] : [];
    })
    .join('\n\n');
}

/** What saving answers means, before the cards that offer them to the Master Profile. */
export function answersNoted(count: number): string {
  return count === 1
    ? 'Anotei a sua resposta: ela vale só para este currículo. A aderência só muda depois que você a adicionar ao Perfil mestre e refizer o diagnóstico.'
    : 'Anotei as suas respostas: elas valem só para este currículo. A aderência só muda depois que você as adicionar ao Perfil mestre e refizer o diagnóstico.';
}

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function listNames(names: string[]): string {
  return new Intl.ListFormat('pt-BR').format(names);
}

/** " na Acme" when the job names its company. */
function atCompany(company: string | undefined): string {
  return company ? ` na ${company}` : '';
}

/** The reply after the job of a new application was read. */
export function jobReadText(title: string, company: string | undefined, next: string): string {
  return `Li a vaga de ${title || 'emprego'}${atCompany(company)}. ${next}`.trim();
}

/** The reply after a new job text was read. */
export function newJobTextRead(title: string, company: string | undefined): string {
  return `Li o novo texto da vaga de ${title || 'emprego'}${atCompany(company)}.`;
}

/** What the card below does not say at a glance; the score itself is only on the card. */
export function fitText(fit: FitAssessment): string {
  const required = fit.requirements.filter(({ priority }) => priority === 'required');
  const missing = required.filter(({ status }) => status === 'missing').length;
  const gaps = missing
    ? `Faltam evidências no seu perfil para ${plural(missing, 'requisito obrigatório', 'requisitos obrigatórios')}.`
    : required.length
      ? 'Todos os requisitos obrigatórios têm evidência no seu perfil.'
      : 'A vaga não traz requisitos obrigatórios.';
  return [gaps, fit.strategySummary].filter(Boolean).join(' ');
}

export function draftText(changes: PlanChange[]): string {
  return changes.length
    ? `Pronto: escrevi o primeiro rascunho, com ${plural(changes.length, 'ajuste', 'ajustes')} em relação ao seu Perfil mestre. Veja o currículo ao lado e peça os ajustes que quiser.`
    : 'Pronto: o primeiro rascunho segue o seu Perfil mestre como está. Peça os ajustes que quiser.';
}

export function rejectionText(rejection: RewriteRejection): string {
  switch (rejection.reason) {
    case 'evidence':
      return 'Sem fonte válida no perfil.';
    case 'length':
      return `Mais longo que ${rejection.limit} caracteres.`;
    case 'number':
      return `${rejection.values.length === 1 ? 'Número' : 'Números'} sem fonte no perfil: ${rejection.values.join(', ')}.`;
    case 'term':
      return `${rejection.values.length === 1 ? 'Termo' : 'Termos'} sem fonte no perfil: ${rejection.values.join(', ')}.`;
  }
}
