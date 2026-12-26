import Fastify, { type FastifyInstance } from 'fastify';
import type { ImproveBulletsInput, JobAnalysis } from '@vitfolio/shared';
import { containsTerm, type ProjectedProfile } from '../services/ai/evidence-guard.js';
import { fakeImportedProfile } from './fake-profile-import.js';
import {
  analyzeJobPrompt,
  assessFitPrompt,
  chatEditPrompt,
  chatQuestionPrompt,
  evidenceQuestionsPrompt,
  improveBulletsPrompt,
  importProfilePrompt,
  polishEvidenceAnswerPrompt,
  proposeFromFitPrompt,
  proposeTailoringPrompt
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
  cvText?: string;
  jobDescription: string;
  jobAnalysis: JobAnalysis;
  masterProfile: ProjectedProfile;
  requirements?: Requirement[];
  candidateAnswers?: { id: string }[];
  evidenceQuestions?: { id: string; question: string; answer: string }[];
  currentPlan?: {
    summary: { text: string };
    experiences: PlanRecord[];
    projects: PlanRecord[];
    selectedEducationIds: string[];
    selectedCertificationIds: string[];
    selectedLanguageIds: string[];
  };
  references?: { itemId: string }[];
  question: { recordId?: string };
  answer: string;
  userMessage?: string;
  /** The writing helper of the profile editors; `answers` has the ones to its questions. */
  record?: ImproveBulletsInput['record'];
  notes?: string;
  answers?: ImproveBulletsInput['answers'];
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

const EDIT_HELP =
  'Modo de teste: nenhuma IA foi chamada. Em "Pedir um ajuste", experimente "encurte o resumo", "oculte um item", "oculte uma certificação" (ou um idioma, ou uma formação) ou "deixe mais impressionante" (parte é recusada). Para simular problemas, use /erro, /invalido ou /lento.';

const QUESTION_HELP =
  'Modo de teste: nenhuma IA foi chamada. Em "Fazer uma pergunta", experimente pedir um ajuste ("oculte um item") para ver o botão de aplicar, ou perguntar sobre futebol para ver uma recusa. Para simular problemas, use /erro, /invalido ou /lento.';

const INTERVIEW_HELP = `Modo de teste: nenhuma IA foi chamada. A resposta de verdade usa a vaga e o seu currículo, por exemplo:

1. Prepare uma história para cada requisito obrigatório: o problema, o que você fez e o resultado.
2. Releia os números do seu currículo e saiba explicar como você chegou a eles.
3. Pense no que dizer sobre os requisitos sem evidência, sem afirmar o que você ainda não fez.`;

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
    location: /^Local:\s*(.+)$/m.exec(jobDescription)?.[1]?.trim() ?? 'Remoto',
    seniority: /s[êe]nior/i.test(jobDescription)
      ? 'Sênior'
      : /j[úu]nior/i.test(jobDescription)
        ? 'Júnior'
        : 'Pleno',
    summary: `Análise simulada pelo modo de teste. A vaga é para um time de produto que cria e mantém serviços digitais com ${technologies.slice(0, 3).join(', ')}.`,
    mustHaveRequirements: technologies.slice(0, required).map((text) => ({ text })),
    niceToHaveRequirements: technologies.slice(required).map((text) => ({ text })),
    eligibility: [
      'Inglês avançado para reuniões com o time internacional',
      'Ensino superior completo',
      'Disponibilidade para uma visita mensal ao escritório'
    ],
    keywords: technologies,
    technologies,
    responsibilities: [
      'Projetar, desenvolver e manter serviços e interfaces do produto',
      'Participar das decisões de arquitetura e das revisões de código',
      'Garantir a qualidade com testes automatizados e monitoramento',
      'Colaborar com produto e design no planejamento das entregas'
    ]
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

const WRITING_QUESTIONS = [
  {
    question: 'Quem usava ou recebia o resultado desse trabalho?',
    why: 'Mostra para quem o seu trabalho fazia diferença.'
  },
  {
    question: 'O que mudou depois que você fez isso?',
    why: 'Um resultado, mesmo simples, deixa o tópico mais forte.'
  },
  {
    question: 'Com que frequência você fazia isso?',
    why: 'Ajuda a mostrar o tamanho da responsabilidade.'
  },
  {
    question: 'Que ferramentas ou métodos você usou?',
    why: 'Mostra como você trabalha.'
  }
];

/** "eu fui responsável por organizar…" becomes "Organizar…": the text without its weak start. */
function strongStart(text: string): string {
  const start = /^(?:eu\s+)?(?:(?:(?:fui|era|sou)\s+)?(?:[oa]\s+)?respons[áa]vel\s+por\s+)?/i;
  const rest = text
    .trim()
    .replace(start, '')
    .replace(/[.\s]+$/, '');
  return `${rest.charAt(0).toLocaleUpperCase('pt-BR')}${rest.slice(1)}`;
}

/**
 * Rewrites the first bullets with a fact of the record itself and turns each sentence the
 * person wrote into a new one, so the guard accepts all of it. With "impressionante" in the
 * notes it also invents a result, which the guard refuses.
 */
function improveBullets({ record, notes = '', answers = [] }: Payload) {
  if (!record) return {};
  const place =
    record.kind === 'experience'
      ? record.company && `na ${record.company}`
      : record.name && `no projeto ${record.name}`;
  const told = [notes, ...answers.map(({ answer }) => answer)]
    .flatMap((text) => text.split(/(?<=[.!?;])\s+|\n+/))
    .map((sentence) => strongStart(sentence))
    .filter((sentence) => sentence.split(/\s+/).length >= 3);
  const [first] = record.bullets;
  return {
    suggestions: [
      ...record.bullets.slice(0, 2).map(({ key, content }) => ({
        key,
        text: `${strongStart(content)}${place && !content.includes(place) ? `, ${place}` : ''}.`,
        reason: 'Começa pela ação e diz onde foi (modo de teste).'
      })),
      ...told.slice(0, 5).map((sentence) => ({
        text: `${sentence}.`,
        reason: 'Veio do que você contou (modo de teste).'
      })),
      ...(/impressionante/i.test(notes)
        ? [
            {
              text: `${strongStart(first?.content ?? notes)}, com 80% de economia.`,
              reason: 'Resultado inventado (modo de teste).'
            }
          ]
        : [])
    ],
    questions: WRITING_QUESTIONS.filter(
      ({ question }) => !answers.some((answered) => answered.question === question)
    ).slice(0, 3)
  };
}

/**
 * A draft that the evidence guard accepts, with every kind of change the chat and
 * the preview show, except selections: the app drops those from a first draft.
 */
function draft({ masterProfile, jobAnalysis, candidateAnswers = [] }: Payload) {
  const { basics, experiences, projects, skillCategories } = masterProfile;
  const skills = skillCategories[0];
  const topSkills = skills?.skills.slice(0, 2).join(' e ');
  const wanted = (skill: string) =>
    jobAnalysis.technologies.some((technology) => containsTerm(skill, technology));
  const hiddenProject = projects.length > 2 ? projects.at(-1) : undefined;
  return {
    strategySummary:
      'Proposta simulada pelo modo de teste: aproxima o título e o resumo da vaga, põe as tecnologias pedidas primeiro e oculta o que pesa menos.',
    ...(skills && basics.headline
      ? {
          headline: {
            proposed: `${basics.headline} | ${topSkills}`,
            evidenceIds: [basics.id, skills.id],
            reason: 'Mostra as principais tecnologias logo no título.'
          }
        }
      : {}),
    ...(skills && basics.summary
      ? {
          summary: {
            proposed: `${basics.summary} Atuação com ${topSkills}.`,
            evidenceIds: [basics.id, skills.id, ...candidateAnswers.map(({ id }) => id)],
            reason: 'Aproxima o resumo da vaga.'
          }
        }
      : {}),
    experiences: experiences.map(({ id, bullets }, index) => {
      const last = bullets.at(-1);
      return {
        id,
        included: true,
        reason: 'Experiência mantida pelo modo de teste.',
        // The current job gets a new order; the others, a rewritten last bullet.
        ...(index === 0 ? { bulletOrder: bullets.map((bullet) => bullet.id).reverse() } : {}),
        bullets:
          index > 0 && last
            ? [
                {
                  id: last.id,
                  proposed: `${last.content.replace(/\.$/, '')}, em parceria com outras áreas.`,
                  evidenceIds: [last.id],
                  reason: 'Destaca a colaboração.'
                }
              ]
            : []
      };
    }),
    projects: hiddenProject
      ? [{ id: hiddenProject.id, included: false, reason: 'Menos relevante para esta vaga.' }]
      : [],
    skillCategories: skillCategories.map((category) => ({
      id: category.id,
      proposedSkills: [
        ...category.skills.filter(wanted),
        ...category.skills.filter((skill) => !wanted(skill))
      ],
      reason: 'Tecnologias da vaga primeiro.'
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

/** Lists of the résumé that an edit can shorten by name. */
const SELECTIONS = [
  { pattern: /certifica/i, key: 'selectedCertificationIds' },
  { pattern: /idioma/i, key: 'selectedLanguageIds' },
  { pattern: /forma[çc]/i, key: 'selectedEducationIds' }
] as const;

function edit(
  { currentPlan, masterProfile, references = [], candidateAnswers = [] }: Payload,
  message: string
) {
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

  const { basics, skillCategories } = masterProfile;
  // Cites what the text uses, as the chat names these sources to the user.
  const summaryEvidence = [
    basics,
    ...skillCategories.filter(({ skills }) =>
      skills.some((skill) => containsTerm(currentPlan.summary.text, skill))
    ),
    ...candidateAnswers
  ].map(({ id }) => id);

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
    const selection = SELECTIONS.find(({ pattern }) => pattern.test(message));
    if (selection && !target) {
      const ids = currentPlan[selection.key];
      return ids.length ? { [selection.key]: ids.slice(0, -1) } : undefined;
    }
    const hidden = target ?? bullets.at(-1);
    return hidden && patchBullet(hidden, { included: false, reason: 'Ocultado a pedido.' });
  }
  if (/encurt|resum|menor|reescrev|melhor|1 página|respostas/i.test(message)) {
    const proposed = shorten(target?.text ?? currentPlan.summary.text);
    if (!proposed) return undefined;
    if (target) return patchBullet(target, { proposed, evidenceIds: [target.id] });
    return {
      summary: { proposed, evidenceIds: summaryEvidence }
    };
  }
  return undefined;
}

function chatEdit(payload: Payload) {
  const patch = edit(payload, payload.userMessage ?? '');
  return patch
    ? { action: 'edit', reply: 'Fiz a alteração pedida (modo de teste).', ...patch }
    : { action: 'answer', reply: EDIT_HELP };
}

function chatQuestion(payload: Payload) {
  const message = payload.userMessage ?? '';
  if (/futebol|receita|piada/i.test(message)) {
    return {
      reply: 'Aqui eu só ajudo com a vaga, o currículo e a candidatura (modo de teste).',
      suggestedEdit: null
    };
  }
  if (/entrevista/i.test(message)) return { reply: INTERVIEW_HELP, suggestedEdit: null };
  if (edit(payload, message)) {
    return {
      reply: 'Não alterei nada. Use o botão abaixo para aplicar este ajuste (modo de teste).',
      suggestedEdit: message
    };
  }
  return { reply: QUESTION_HELP, suggestedEdit: null };
}

const STEPS = new Map<string, { name: string; respond: (payload: Payload) => object }>([
  [
    importProfilePrompt,
    { name: 'importProfile', respond: ({ cvText = '' }) => fakeImportedProfile(cvText) }
  ],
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
  [improveBulletsPrompt, { name: 'improveBullets', respond: improveBullets }],
  [
    proposeTailoringPrompt,
    {
      name: 'proposeTailoring',
      respond: (payload) => ({ ...draft(payload), assessments: assess(payload) })
    }
  ],
  [proposeFromFitPrompt, { name: 'proposeTailoring', respond: draft }],
  [chatEditPrompt, { name: 'chatEdit', respond: chatEdit }],
  [chatQuestionPrompt, { name: 'chatQuestion', respond: chatQuestion }]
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

      const typed =
        payload.userMessage ?? payload.jobDescription ?? payload.cvText ?? payload.notes ?? '';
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
