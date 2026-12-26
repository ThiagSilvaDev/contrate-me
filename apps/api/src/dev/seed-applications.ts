import type {
  ApplicationOutcome,
  ApplicationSource,
  ApplicationSummary,
  ChatTurnEvent,
  ChatTurnInput
} from '@vitfolio/shared';
import type { AppDatabase, DatabaseHandle } from '../db/client.js';
import type { ApiClient } from './sign-in.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const INTERVIEW_HOUR = 14;

const DRAFT = { command: 'proceed' } as const;
const FILES = { command: 'generate' } as const;

interface Sample {
  title: string;
  company: string;
  location: string;
  about: string;
  requirements: string;
  source?: ApplicationSource;
  /** Chat turns after the job is analyzed. */
  turns: Partial<ChatTurnInput>[];
  /** All dates are counted in days before today, so an interview ahead has a negative one. */
  created: number;
  submitted?: number;
  responded?: number;
  interview?: number;
  interviewDate?: number;
  offer?: number;
  outcome?: { result: ApplicationOutcome; at: number };
}

/** Fictional postings, at least one for each stage the applications list shows. */
const SAMPLES: Sample[] = [
  {
    title: 'Desenvolvimento Full-Stack Sênior',
    company: 'Rota Clara Logística',
    location: 'Remoto',
    about: 'Plataforma que planeja entregas para transportadoras de todo o país.',
    requirements: 'TypeScript, React, Node.js, PostgreSQL, Docker, Kafka e Angular',
    turns: [],
    created: 0
  },
  {
    title: 'Especialista Back-End',
    company: 'Banco Jacarandá',
    location: 'São Paulo, SP (híbrido)',
    about: 'Time responsável pelos serviços de conta e cartão do banco.',
    requirements: 'Node.js, TypeScript, Kafka, Kubernetes, PostgreSQL, Redis e Java',
    turns: [
      {
        ...DRAFT,
        answers: [
          { questionId: 'question-1', answer: 'Usei filas para integrar os serviços de cobrança.' }
        ]
      },
      { text: 'Encurte o resumo', intent: 'edit' },
      { text: 'Oculte uma certificação', intent: 'edit' },
      { text: 'Como ficou meu currículo para esta vaga?', intent: 'question' }
    ],
    created: 2
  },
  {
    title: 'Desenvolvimento Front-End Pleno',
    company: 'Livraria Maré',
    location: 'Remoto',
    about: 'Loja on-line de livros com foco em acessibilidade.',
    requirements: 'React, TypeScript, JavaScript, Svelte e GraphQL',
    source: 'company_site',
    turns: [DRAFT, FILES],
    created: 4
  },
  {
    title: 'Desenvolvimento Full-Stack Pleno',
    company: 'Verde Campo Tecnologia',
    location: 'Ribeirão Preto, SP',
    about: 'Sistema de gestão para cooperativas agrícolas.',
    requirements: 'Python, PostgreSQL, React, Docker e Azure',
    source: 'linkedin',
    turns: [DRAFT, FILES],
    created: 8,
    submitted: 6
  },
  {
    title: 'Engenharia de Plataforma Sênior',
    company: 'Órbita Dados',
    location: 'Remoto',
    about: 'Infraestrutura interna para times de produto e de dados.',
    requirements: 'Kubernetes, Docker, AWS, Terraform, Go e Python',
    source: 'gupy',
    turns: [DRAFT, { text: 'Oculte um item', intent: 'edit' }, FILES],
    created: 17,
    submitted: 15
  },
  {
    title: 'Liderança Técnica Full-Stack',
    company: 'Clínica Aurora Digital',
    location: 'Campinas, SP (híbrido)',
    about: 'Agendamento, prontuário e teleconsulta para clínicas.',
    requirements: 'Node.js, TypeScript, React, PostgreSQL, AWS e Docker',
    source: 'linkedin',
    turns: [DRAFT, FILES],
    created: 20,
    submitted: 19,
    responded: 9
  },
  {
    title: 'Desenvolvimento Back-End Sênior',
    company: 'Passarela Pagamentos',
    location: 'Remoto',
    about: 'Meios de pagamento para lojas virtuais.',
    requirements: 'TypeScript, Node.js, PostgreSQL, Redis, Docker e Kubernetes',
    source: 'referral',
    turns: [DRAFT, { text: 'Deixe o currículo em 1 página.', intent: 'edit' }, FILES],
    created: 27,
    submitted: 26,
    responded: 18,
    interview: 5,
    interviewDate: -2
  },
  {
    title: 'Especialista Full-Stack',
    company: 'Escola Nuvem Azul',
    location: 'São Paulo, SP',
    about: 'Plataforma de ensino a distância para escolas públicas.',
    requirements: 'React, Node.js, TypeScript, PostgreSQL e GraphQL',
    source: 'recruiter',
    turns: [DRAFT, FILES],
    created: 41,
    submitted: 40,
    responded: 33,
    interview: 24,
    offer: 3
  },
  {
    title: 'Desenvolvimento Java Sênior',
    company: 'Seguros Atalaia',
    location: 'Curitiba, PR',
    about: 'Modernização dos sistemas de apólices e sinistros.',
    requirements: 'Java, Angular, Kafka, Azure, Docker e MySQL',
    source: 'gupy',
    turns: [DRAFT, FILES],
    created: 34,
    submitted: 33,
    responded: 25,
    outcome: { result: 'rejected', at: 22 }
  },
  {
    title: 'Desenvolvimento Web Pleno',
    company: 'Agência Pipa',
    location: 'Remoto',
    about: 'Sites e aplicativos para campanhas de marcas.',
    requirements: 'JavaScript, Vue, React e MongoDB',
    source: 'linkedin',
    turns: [DRAFT, FILES],
    created: 50,
    submitted: 48,
    outcome: { result: 'no_response', at: 18 }
  },
  {
    title: 'Engenharia de Software Sênior',
    company: 'Trilho Mobilidade',
    location: 'Belo Horizonte, MG',
    about: 'Bilhetagem e informação em tempo real para o transporte público.',
    requirements: 'Python, Kafka, PostgreSQL, AWS e Angular',
    turns: [DRAFT, FILES],
    created: 44,
    submitted: 43,
    responded: 36,
    interview: 30,
    outcome: { result: 'withdrawn', at: 28 }
  },
  {
    title: 'Desenvolvimento Full-Stack (temporário)',
    company: 'Festival Girassol',
    location: 'Remoto',
    about: 'Venda de ingressos e programação de um festival de música.',
    requirements: 'TypeScript, React, Node.js e PostgreSQL',
    source: 'referral',
    turns: [DRAFT, FILES],
    created: 130,
    submitted: 128,
    responded: 121,
    interview: 118,
    offer: 110,
    outcome: { result: 'accepted', at: 108 }
  }
];

function jobText({ title, company, location, about, requirements }: Sample): string {
  return [
    title,
    `Empresa: ${company}`,
    `Local: ${location}`,
    '',
    about,
    '',
    'O que você vai fazer:',
    '- Desenvolver e manter os serviços e as telas do produto',
    '- Participar das decisões técnicas e das revisões de código',
    '- Acompanhar a qualidade e o desempenho em produção',
    '',
    `Requisitos: ${requirements}.`,
    'Benefícios: plano de saúde, vale-refeição e horário flexível.'
  ].join('\n');
}

/**
 * Fills an empty list with sample applications. They go through the real chat, so each
 * has its conversation, versions and files; only the dates are moved into the past.
 */
export async function seedApplications(
  app: ApiClient,
  { db }: DatabaseHandle,
  log: (line: string) => void = () => {}
): Promise<void> {
  const current = await app.inject({ method: 'GET', url: '/api/applications' });
  if (current.json<ApplicationSummary[]>().length) return;

  const send = async (url: string, payload: object): Promise<string> => {
    const res = await app.inject({
      method: 'POST',
      url,
      payload: { model: 'auto', reasoning: 'off', ...payload }
    });
    const messages = res.body
      .split('\n\n')
      .filter((chunk) => chunk.startsWith('data: '))
      .map((chunk) => JSON.parse(chunk.slice('data: '.length)) as ChatTurnEvent)
      .flatMap((event) => (event.type === 'message' ? [event.message] : []));
    const failed = messages.some(({ cards }) => cards.some(({ kind }) => kind === 'error'));
    if (res.statusCode >= 400 || failed || !messages[0]) {
      throw new Error(`Seeding ${url} failed: ${res.body}`);
    }
    return messages[0].applicationId;
  };

  // Oldest first, as a person would have created them.
  const samples = [...SAMPLES].sort((a, b) => b.created - a.created);
  for (const [index, sample] of samples.entries()) {
    log(`[seed] ${index + 1}/${samples.length} ${sample.title} · ${sample.company}`);
    const id = await send('/api/applications/chat', {
      text: jobText(sample),
      ...(sample.source ? { source: sample.source } : {})
    });
    for (const turn of sample.turns) await send(`/api/applications/${id}/chat`, turn);
    await moveToPast(db, id, sample);
  }
}

/** Interviews are not booked for 7:22. */
function atHour(iso: string, hour: number): string {
  const moment = new Date(iso);
  moment.setHours(hour, 0, 0, 0);
  return moment.toISOString();
}

async function moveToPast(db: AppDatabase, id: string, sample: Sample): Promise<void> {
  const { created, submitted, responded, interview, offer, outcome } = sample;
  const date = (days: number | undefined) =>
    days === undefined ? null : new Date(Date.now() - days * DAY_MS).toISOString();
  const interviewDate = date(sample.interviewDate);
  const latest = Math.min(
    ...[created, submitted, responded, interview, offer, outcome?.at].filter(
      (days) => days !== undefined
    )
  );
  await db.application.update({
    where: { id },
    data: {
      createdAt: date(created)!,
      updatedAt: date(latest)!,
      submittedAt: date(submitted),
      respondedAt: date(responded),
      interviewAt: date(interview),
      interviewDate: interviewDate && atHour(interviewDate, INTERVIEW_HOUR),
      offerAt: date(offer),
      outcome: outcome?.result ?? null,
      outcomeAt: date(outcome?.at)
    }
  });
  const shift = (iso: string) => new Date(Date.parse(iso) - created * DAY_MS).toISOString();
  const messages = await db.applicationMessage.findMany({
    where: { applicationId: id },
    select: { id: true, createdAt: true }
  });
  for (const row of messages) {
    await db.applicationMessage.update({
      where: { id: row.id },
      data: { createdAt: shift(row.createdAt) }
    });
  }
  const checkpoints = await db.applicationCheckpoint.findMany({
    where: { applicationId: id },
    select: { id: true, createdAt: true }
  });
  for (const row of checkpoints) {
    await db.applicationCheckpoint.update({
      where: { id: row.id },
      data: { createdAt: shift(row.createdAt) }
    });
  }
}
