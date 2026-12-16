import Fastify, { type FastifyInstance } from 'fastify';
import type { JobAnalysis } from '@contrate-me/shared';
import { containsTerm, type ProjectedProfile } from '../services/ai/evidence-guard.js';
import {
  analyzeJobPrompt,
  assessFitPrompt,
  chatTurnPrompt,
  evidenceQuestionsPrompt,
  polishEvidenceAnswerPrompt,
  proposeFromFitPrompt,
  proposeTailoringPrompt,
  refineTailoringPrompt
} from '../services/ai/prompts.js';

/**
 * A stand-in for the DeepSeek and OpenAI chat endpoints, used by `mise run dev:fake`.
 * It answers each step with canned rules over the request payload, so the real AI
 * client, the evidence guard and the chat all run without spending tokens.
 */

interface FakeRequest {
  model: string;
  messages: { role: string; content: string }[];
  thinking?: unknown;
  temperature?: unknown;
  max_tokens?: unknown;
  reasoning_effort?: string;
}

interface Requirement {
  id: string;
  text: string;
  status?: string;
}

interface PlanRecord {
  id: string;
  included: boolean;
  bullets: { id: string; included: boolean; text: string }[];
}

/** The fields the app's steps put in the user message; each step sends some of them. */
interface Payload {
  jobDescription: string;
  jobAnalysis: JobAnalysis;
  masterProfile: ProjectedProfile;
  requirements?: Requirement[];
  evidenceQuestions?: { id: string; question: string; answer: string }[];
  currentPlan?: { summary: { text: string }; experiences: PlanRecord[]; projects: PlanRecord[] };
  references?: { itemId: string }[];
  question: { recordId?: string };
  answer: string;
  userMessage?: string;
  userInstruction?: string;
}

const KNOWN_TECHNOLOGIES = [
  'TypeScript',
  'JavaScript',
  'Node.js',
  'Python',
  'Java',
  'Go',
  'React',
  'Svelte',
  'Angular',
  'Vue',
  'PostgreSQL',
  'MySQL',
  'MongoDB',
  'Redis',
  'Docker',
  'Kubernetes',
  'AWS',
  'Azure',
  'GraphQL',
  'Kafka',
  'Terraform'
];

const HELP =
  'Modo de teste: nenhuma IA foi chamada. Experimente "encurte o resumo", "oculte um item", "deixe mais impressionante" (parte é recusada), "pode seguir", "refaça o rascunho", "reavalie", "faça mais perguntas" ou "gere o pdf". Para simular problemas, use /erro, /invalido ou /lento.';

function analyzeJob({ jobDescription }: Payload) {
  const lines = jobDescription
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const found = KNOWN_TECHNOLOGIES.filter((term) => containsTerm(jobDescription, term));
  const technologies = found.length ? found : ['TypeScript', 'Node.js', 'Docker'];
  const required = Math.max(1, Math.ceil(technologies.length * 0.7));
  return {
    title: (lines[0] ?? 'Vaga de teste').slice(0, 80),
    company: /^Empresa:\s*(.+)$/m.exec(jobDescription)?.[1]?.trim() ?? 'Empresa de Teste',
    location: 'Remoto',
    seniority: 'Pleno',
    summary: 'Análise simulada pelo modo de teste.',
    mustHaveRequirements: technologies.slice(0, required).map((text) => ({ text })),
    niceToHaveRequirements: technologies.slice(required).map((text) => ({ text })),
    eligibility: [],
    keywords: technologies,
    technologies,
    responsibilities: ['Responsabilidade simulada']
  };
}

function assess({ masterProfile, requirements = [] }: Payload) {
  const bullets = [...masterProfile.experiences, ...masterProfile.projects].flatMap(
    (record) => record.bullets
  );
  return requirements.map(({ id, text }) => {
    const proof = bullets.filter(({ content }) => containsTerm(content, text));
    const listed = masterProfile.skillCategories.filter(({ skills }) =>
      skills.some((skill) => containsTerm(skill, text))
    );
    const [status, sources, note] = proof.length
      ? (['supported', proof, 'Aparece em uma experiência ou projeto.'] as const)
      : listed.length
        ? (['partial', listed, 'Está só na lista de habilidades.'] as const)
        : (['missing', [], 'Não aparece no perfil.'] as const);
    return { id, status, evidenceIds: sources.map((source) => source.id), note };
  });
}

function askQuestions({ masterProfile, requirements = [] }: Payload) {
  const gaps = requirements.filter(({ status }) => status !== 'supported').slice(0, 2);
  const record = masterProfile.experiences[0];
  const bullet = record?.bullets[0];
  return {
    questions: [
      ...gaps.map(({ id, text }) => ({
        requirementId: id,
        recordId: record?.id,
        question: `Você já usou ${text}? Em qual experiência?`,
        why: `A vaga pede ${text} e o perfil não mostra onde você usou.`
      })),
      ...(record && bullet
        ? [
            {
              recordId: record.id,
              bulletId: bullet.id,
              question: `Qual foi o resultado do seu trabalho em ${record.company}?`,
              why: 'Um resultado concreto fortalece a experiência.'
            }
          ]
        : [])
    ]
  };
}

/** A draft with visible changes that the evidence guard accepts. */
function draft({ masterProfile }: Payload) {
  const skills = masterProfile.skillCategories[0];
  const { basics } = masterProfile;
  return {
    strategySummary: 'Proposta simulada pelo modo de teste.',
    ...(skills && basics.summary
      ? {
          summary: {
            proposed: `${basics.summary} Atuação com ${skills.skills.slice(0, 2).join(' e ')}.`,
            evidenceIds: [basics.id, skills.id],
            reason: 'Aproxima o resumo da vaga.'
          }
        }
      : {}),
    experiences: masterProfile.experiences.map(({ id, bullets }) => ({
      id,
      included: true,
      reason: 'Experiência mantida pelo modo de teste.',
      bulletOrder: bullets.map((bullet) => bullet.id).reverse()
    }))
  };
}

/** The first half of the text, or undefined when it is too short to cut. */
function shorten(text: string): string | undefined {
  const words = text.trim().split(/\s+/);
  if (words.length < 4) return undefined;
  const half = words.slice(0, Math.ceil(words.length / 2)).join(' ');
  // Do not end on a dangling connector ("interfaces web e").
  return `${half.replace(/(?:[\s.,;:]+(?:e|ou|de|da|do|em|com|para))*[\s.,;:]*$/i, '')}.`;
}

/** Answers written after the prefix that "Responder" puts in the message box. */
function quotedAnswers(message: string, questions: { id: string; question: string }[]) {
  const parts = message.split(/Sobre a pergunta \d+ \(“(.*?)”\):/);
  const answers: { questionId: string; answer: string }[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    // By text: the number is the position in the card, which may list only some questions.
    const quoted = parts[i]!.replace(/…$/, '');
    const question = questions.find((item) => item.question.startsWith(quoted));
    const answer = parts[i + 1]?.trim();
    if (question && answer) answers.push({ questionId: question.id, answer });
  }
  return answers;
}

function edit({ currentPlan, masterProfile, references = [] }: Payload, message: string) {
  if (!currentPlan) return undefined;
  const groups = ['experiences', 'projects'] as const;
  const pointed = new Set(references.map(({ itemId }) => itemId));
  const bullets = groups.flatMap((group) =>
    currentPlan[group].flatMap((record) =>
      record.bullets
        .filter(({ included }) => record.included && included)
        .map((bullet) => ({ group, recordId: record.id, ...bullet }))
    )
  );
  const target = bullets.find(({ id }) => pointed.has(id));
  const patchBullet = ({ group, recordId, id }: (typeof bullets)[number], change: object) => ({
    [group]: [{ id: recordId, bullets: [{ id, ...change }] }]
  });

  const { basics, skillCategories, experiences } = masterProfile;
  const summaryEvidence = [basics, ...skillCategories, ...experiences].map(({ id }) => id);

  if (/impressionante/i.test(message)) {
    // One change the evidence guard accepts and one it refuses.
    const inflated = target ?? bullets[0];
    const proposed = shorten(currentPlan.summary.text);
    if (!inflated || !proposed) return undefined;
    return {
      summary: { proposed, evidenceIds: summaryEvidence },
      ...patchBullet(inflated, {
        proposed: `${inflated.text} Reduziu os custos em 80% com Kubernetes.`,
        evidenceIds: [inflated.id]
      })
    };
  }
  if (/ocult|remov|tir[ea]/i.test(message)) {
    const hidden = target ?? bullets.at(-1);
    return hidden && patchBullet(hidden, { included: false, reason: 'Ocultado a pedido.' });
  }
  if (/encurt|resum|menor|reescrev|melhor/i.test(message)) {
    const proposed = shorten(target?.text ?? currentPlan.summary.text);
    if (!proposed) return undefined;
    if (target) return patchBullet(target, { proposed, evidenceIds: [target.id] });
    return {
      summary: { proposed, evidenceIds: summaryEvidence }
    };
  }
  return undefined;
}

function chatTurn(payload: Payload) {
  const message = payload.userMessage ?? '';
  const act = (action: string, reply: string, extra: object = {}) => ({ action, reply, ...extra });
  const answers = quotedAnswers(message, payload.evidenceQuestions ?? []);
  if (answers.length) {
    return act('answer', 'Anotei as suas respostas. Diga "pode seguir" para o rascunho.', {
      answers
    });
  }
  if (/pode seguir|rascunho/i.test(message)) return act('draft', 'Vou escrever o rascunho.');
  if (/\b(pdf|word|docx)\b/i.test(message)) return act('generate', 'Vou gerar os arquivos.');
  if (/reavali/i.test(message)) return act('reassess', 'Vou reavaliar o seu perfil.');
  if (/pergunt/i.test(message)) return act('ask_questions', 'Vou procurar novas perguntas.');
  const patch = edit(payload, message);
  if (patch) return act('edit', 'Fiz a alteração pedida (modo de teste).', patch);
  // Before the draft, any other message answers the first open question.
  const open = payload.evidenceQuestions?.find(({ answer }) => !answer.trim());
  if (open && !payload.currentPlan) {
    return act('answer', 'Anotei a sua resposta. Diga "pode seguir" para o rascunho.', {
      answers: [{ questionId: open.id, answer: message }]
    });
  }
  return act('answer', HELP);
}

const STEPS = new Map<string, { name: string; respond: (payload: Payload) => object }>([
  [analyzeJobPrompt, { name: 'analyzeJob', respond: analyzeJob }],
  [
    assessFitPrompt,
    {
      name: 'assessFit',
      respond: (payload) => ({
        strategySummary: 'Diagnóstico simulado pelo modo de teste.',
        assessments: assess(payload)
      })
    }
  ],
  [evidenceQuestionsPrompt, { name: 'askEvidenceQuestions', respond: askQuestions }],
  [
    polishEvidenceAnswerPrompt,
    {
      name: 'polishEvidenceAnswer',
      respond: ({ answer, question }) => ({
        kind: 'bullet',
        text: answer,
        recordId: question.recordId,
        note: 'Sugestão simulada a partir da sua resposta.'
      })
    }
  ],
  [
    proposeTailoringPrompt,
    {
      name: 'proposeTailoring',
      respond: (payload) => ({ ...draft(payload), assessments: assess(payload) })
    }
  ],
  [proposeFromFitPrompt, { name: 'proposeTailoring', respond: draft }],
  [chatTurnPrompt, { name: 'chatTurn', respond: chatTurn }],
  [
    refineTailoringPrompt,
    {
      name: 'refineTailoring',
      respond: (payload) => ({
        ...edit(payload, payload.userInstruction ?? ''),
        refinementNote: 'Ajuste simulado pelo modo de teste.'
      })
    }
  ]
]);

/** Parameters the real provider rejects, so a wrong request fails here too. */
function requestProblem(provider: string, request: FakeRequest): string | undefined {
  const openai = provider === 'openai';
  if (openai !== request.model.startsWith('gpt-')) {
    return `model ${request.model} was sent to ${provider}`;
  }
  if (!openai) return undefined;
  const rejected = (['thinking', 'temperature', 'max_tokens'] as const).find(
    (name) => request[name] !== undefined
  );
  return rejected && `unsupported parameter for ${request.model}: ${rejected}`;
}

export interface FakeAiOptions {
  /** Pause before each answer, so the status messages can be seen. */
  delayMs?: number;
  /** Pause of a message with `/lento`. */
  slowDelayMs?: number;
  log?: (line: string) => void;
}

/** Serves `/deepseek/chat/completions` and `/openai/chat/completions`. */
export function createFakeAi({
  delayMs = 0,
  slowDelayMs = 10_000,
  log = () => {}
}: FakeAiOptions = {}): FastifyInstance {
  const app = Fastify({ bodyLimit: 8 * 1024 * 1024 });
  // `/erro` fails once per text, so "try again" can be tested too.
  const failed = new Set<string>();

  app.post<{ Params: { provider: string }; Body: FakeRequest }>(
    '/:provider/chat/completions',
    async ({ params: { provider }, body }, reply) => {
      const fail = (message: string) => reply.code(400).send({ error: { message } });
      const problem = requestProblem(provider, body);
      if (problem) return fail(problem);
      const step = STEPS.get(body.messages[0]?.content ?? '');
      if (!step) return fail('unknown prompt: add its step to src/dev/fake-ai.ts');
      const payload = JSON.parse(body.messages[1]?.content ?? '{}') as Payload;
      log(`[fake-ai] ${step.name} → ${body.model} (${body.reasoning_effort ?? 'off'})`);

      const typed = payload.userMessage ?? payload.userInstruction ?? payload.jobDescription ?? '';
      const pause = typed.includes('/lento') ? slowDelayMs : delayMs;
      await new Promise((resolve) => setTimeout(resolve, pause));
      if (typed.includes('/erro') && !failed.has(typed)) {
        failed.add(typed);
        return fail('Erro simulado pelo modo de teste. Tente de novo.');
      }
      const content = typed.includes('/invalido')
        ? 'isto não é JSON'
        : JSON.stringify(step.respond(payload));
      return {
        id: 'fake',
        object: 'chat.completion',
        created: 0,
        model: body.model,
        choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }]
      };
    }
  );
  return app;
}
