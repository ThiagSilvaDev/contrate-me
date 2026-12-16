import type { FastifyInstance } from 'fastify';
import type {
  CertificationInput,
  EducationInput,
  ExperienceInput,
  FullProfile,
  LanguageInput,
  ProfileInput,
  ProjectInput,
  SkillCategoryInput
} from '@contrate-me/shared';

type Unsorted<T> = Omit<T, 'sortOrder'>;
type WithBullets<T> = Omit<Unsorted<T>, 'bullets'> & { bullets: string[] };

/*
 * A fictional person with every profile field filled. Links use example.com, so none
 * points at someone real. AWS, Kafka, Terraform and GraphQL appear only in the skills list
 * (the fake AI calls them partial), and Angular, Azure and Java nowhere (missing).
 */
const BASICS: ProfileInput = {
  fullName: 'Alex Moreira Tavares',
  headline: 'Especialista Full-Stack com foco em produtos de pagamento',
  email: 'alex.tavares@example.com',
  phone: '(11) 90000-0000',
  location: 'São Paulo, SP',
  linkedinUrl: 'https://linkedin.example.com/in/alex-tavares',
  githubUrl: 'https://github.example.com/alex-tavares',
  portfolioUrl: 'https://alex-tavares.example.com',
  summary:
    'Especialista em desenvolvimento full-stack, com experiência em APIs, interfaces web e integração de sistemas para pagamentos, varejo e saúde. Conduz projetos da descoberta à operação, com atenção a testes, observabilidade e acessibilidade. Apoia o crescimento técnico do time com revisão de código, mentoria e documentação.'
};

const EXPERIENCES: WithBullets<ExperienceInput>[] = [
  {
    company: 'Nuvem Andina Pagamentos',
    role: 'Especialista Full-Stack',
    subtitle: 'Plataforma de cobranças para pequenas empresas',
    location: 'Remoto',
    startDate: 'Mar 2022',
    endDate: '',
    isCurrent: true,
    bullets: [
      'Projetou APIs de cobrança em TypeScript e Node.js que processam 1,2 milhão de transações por mês.',
      'Reduziu o tempo médio de resposta do checkout de 900 ms para 280 ms com Redis e revisão de consultas no PostgreSQL.',
      'Liderou a migração de um monólito para 6 serviços em Docker e Kubernetes, sem interromper a operação.',
      'Criou um painel de conciliação em React usado por 40 pessoas do time financeiro.',
      'Orientou 4 pessoas desenvolvedoras com programação em par e revisões de código semanais.'
    ]
  },
  {
    company: 'Mercato Vivo',
    role: 'Desenvolvimento Full-Stack Pleno',
    subtitle: 'Comércio eletrônico de alimentos frescos',
    location: 'São Paulo, SP (híbrido)',
    startDate: 'Jan 2019',
    endDate: 'Fev 2022',
    isCurrent: false,
    bullets: [
      'Reescreveu o catálogo em React e TypeScript, com aumento de 18% na conversão em celulares.',
      'Integrou 3 transportadoras por filas e webhooks, com novas tentativas automáticas em caso de falha.',
      'Implantou testes de ponta a ponta e integração contínua, reduzindo de 5 para 1 os incidentes mensais após publicações.',
      'Adaptou a loja às diretrizes de acessibilidade WCAG com apoio do time de design.'
    ]
  },
  {
    company: 'Horizonte Saúde Digital',
    role: 'Desenvolvimento Back-End Júnior',
    subtitle: 'Agendamento e prontuário para clínicas',
    location: 'Campinas, SP',
    startDate: 'Jul 2016',
    endDate: 'Dez 2018',
    isCurrent: false,
    bullets: [
      'Desenvolveu serviços de agendamento em Python e PostgreSQL para 25 clínicas.',
      'Automatizou a importação de prontuários, eliminando 12 horas semanais de digitação.',
      'Documentou as integrações com laboratórios e apoiou o atendimento de segundo nível.'
    ]
  },
  {
    company: 'Estúdio Trama',
    role: 'Estágio em Desenvolvimento Web',
    subtitle: 'Agência de sites institucionais',
    location: 'Campinas, SP',
    startDate: 'Fev 2015',
    endDate: 'Jun 2016',
    isCurrent: false,
    bullets: [
      'Criou páginas responsivas em HTML, CSS e JavaScript para 15 clientes.',
      'Publicou e manteve sites em servidores Linux, com rotina de cópias de segurança.'
    ]
  }
];

const PROJECTS: WithBullets<ProjectInput>[] = [
  {
    name: 'Rota Solidária',
    roleOrContext: 'Projeto voluntário',
    url: 'https://rota-solidaria.example.com',
    repoUrl: 'https://github.example.com/alex-tavares/rota-solidaria',
    techStack: ['Svelte', 'Node.js', 'PostgreSQL'],
    startDate: 'Abr 2023',
    endDate: '',
    isCurrent: true,
    bullets: [
      'Criou um aplicativo em Svelte que organiza a entrega de doações de 8 instituições.',
      'Implementou o cálculo de rotas com dados abertos de mapas e uso sem conexão.'
    ]
  },
  {
    name: 'Painel Clima Aberto',
    roleOrContext: 'Projeto pessoal',
    url: 'https://clima-aberto.example.com',
    repoUrl: 'https://github.example.com/alex-tavares/clima-aberto',
    techStack: ['Python', 'PostgreSQL', 'Docker'],
    startDate: 'Jan 2021',
    endDate: 'Nov 2021',
    isCurrent: false,
    bullets: [
      'Desenvolveu coletores em Python que reúnem dados de 60 estações meteorológicas.',
      'Publicou gráficos históricos com atualização diária e exportação em CSV.'
    ]
  },
  {
    name: 'Biblioteca Formulários Leves',
    roleOrContext: 'Código aberto',
    url: 'https://formularios-leves.example.com',
    repoUrl: 'https://github.example.com/alex-tavares/formularios-leves',
    techStack: ['TypeScript', 'React'],
    startDate: 'Mai 2020',
    endDate: 'Dez 2020',
    isCurrent: false,
    bullets: [
      'Publicou uma biblioteca de formulários acessíveis em TypeScript, com documentação e exemplos.'
    ]
  }
];

const EDUCATIONS: Unsorted<EducationInput>[] = [
  {
    institution: 'Universidade Fictícia de São Paulo',
    degree: 'Mestrado',
    fieldOfStudy: 'Engenharia de Software',
    startDate: '2019',
    endDate: '2021'
  },
  {
    institution: 'Universidade Fictícia de Campinas',
    degree: 'Bacharelado',
    fieldOfStudy: 'Ciência da Computação',
    startDate: '2012',
    endDate: '2016'
  },
  {
    institution: 'Escola Técnica de Exemplo',
    degree: 'Curso Técnico',
    fieldOfStudy: 'Informática',
    startDate: '2010',
    endDate: '2011'
  }
];

const SKILLS: Unsorted<SkillCategoryInput>[] = [
  { name: 'Linguagens', skills: ['TypeScript', 'JavaScript', 'Python', 'SQL'] },
  { name: 'Front-end', skills: ['React', 'Svelte', 'HTML', 'CSS', 'Tailwind CSS'] },
  { name: 'Back-end', skills: ['Node.js', 'Fastify', 'GraphQL', 'Kafka', 'APIs REST'] },
  { name: 'Dados', skills: ['PostgreSQL', 'Redis', 'SQLite'] },
  { name: 'Nuvem e operação', skills: ['AWS', 'Docker', 'Kubernetes', 'Terraform', 'Linux'] },
  { name: 'Práticas', skills: ['Testes automatizados', 'Acessibilidade', 'Mentoria', 'Scrum'] }
];

const CERTIFICATIONS: Unsorted<CertificationInput>[] = [
  {
    name: 'AWS Certified Solutions Architect – Associate',
    issuer: 'Amazon Web Services',
    issueDate: 'Ago 2023',
    url: 'https://credenciais.example.com/aws-saa'
  },
  {
    name: 'Certified Kubernetes Application Developer',
    issuer: 'Cloud Native Computing Foundation',
    issueDate: 'Mai 2022',
    url: 'https://credenciais.example.com/ckad'
  },
  {
    name: 'Professional Scrum Master I',
    issuer: 'Scrum.org',
    issueDate: 'Out 2020',
    url: 'https://credenciais.example.com/psm-1'
  }
];

const LANGUAGES: Unsorted<LanguageInput>[] = [
  { name: 'Português', proficiency: 'Nativo' },
  { name: 'Inglês', proficiency: 'Avançado C1' },
  { name: 'Espanhol', proficiency: 'Intermediário B1' }
];

const withBullets = <T extends { bullets: string[] }>(records: T[]) =>
  records.map((record) => ({
    ...record,
    bullets: record.bullets.map((content, sortOrder) => ({ content, sortOrder }))
  }));

const COLLECTIONS: readonly (readonly [path: string, records: object[]])[] = [
  ['/experiences', withBullets(EXPERIENCES)],
  ['/projects', withBullets(PROJECTS)],
  ['/educations', EDUCATIONS],
  ['/skills', SKILLS],
  ['/certifications', CERTIFICATIONS],
  ['/languages', LANGUAGES]
];

/** Fills the placeholder profile with a fictional person; an existing one is left alone. */
export async function seedProfile(app: FastifyInstance): Promise<void> {
  const current = await app.inject({ method: 'GET', url: '/api/profile' });
  const { experiences, projects } = current.json() as FullProfile;
  if (experiences.length || projects.length) return;
  const save = async (method: 'PUT' | 'POST', path: string, payload: object) => {
    const res = await app.inject({ method, url: `/api/profile${path}`, payload });
    if (res.statusCode >= 400) throw new Error(`Seeding /api/profile${path} failed: ${res.body}`);
  };
  await save('PUT', '', BASICS);
  for (const [path, records] of COLLECTIONS) {
    for (const [sortOrder, record] of records.entries()) {
      await save('POST', path, { ...record, sortOrder });
    }
  }
}
