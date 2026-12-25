/**
 * The sample person and jobs of the page, all fictional. They follow the app's own rules
 * (docs/DOMAIN.md §4.1): a line written for a job says only what its item in the profile says.
 * `example.test.ts` checks it.
 */

export interface ProfileItem {
  id: string;
  text: string;
}

export interface Role {
  id: string;
  role: string;
  company: string;
  period: string;
  items: ProfileItem[];
}

export interface Requirement {
  name: string;
  /** Words of the résumé that prove it. Empty when the profile has none. */
  proof: string[];
}

export interface TailoredItem {
  /** The profile item it comes from. */
  id: string;
  /** Left out when the item keeps its own text. */
  text?: string;
}

export interface Job {
  id: string;
  /** Short name, for the tabs. */
  tab: string;
  title: string;
  requirements: Requirement[];
  headline: string;
  summary: string;
  /** Items kept in each role, in the order that suits the job. */
  items: Record<string, TailoredItem[]>;
}

export const person = {
  name: 'Ana Souza',
  contacts: ['ana@example.com', '(11) 98888-0000', 'São Paulo, SP'],
  tools: 'Excel, Power BI, Word',
  languages: 'Português\u00a0–\u00a0nativo, Inglês\u00a0–\u00a0intermediário',
  course: 'Bacharelado – Administração',
  school: 'Universidade do Vale | 2016 – 2019'
};

export const roles: Role[] = [
  {
    id: 'rede-lume',
    role: 'Assistente Administrativa',
    company: 'Rede Lume',
    period: 'Mar 2022 – Atual',
    items: [
      {
        id: 'escritorio',
        text: 'Cuidou da rotina do escritório que atende 40 lojas: contas a pagar, pedidos de estoque e atendimento a fornecedores.'
      },
      { id: 'relatorio', text: 'Montou o relatório semanal de vendas no Excel e no Power BI.' },
      { id: 'treino', text: 'Treinou 6 colegas no sistema de pedidos.' }
    ]
  },
  {
    id: 'rota-norte',
    role: 'Auxiliar de Logística',
    company: 'Rota Norte',
    period: 'Jan 2020 – Fev 2022',
    items: [
      { id: 'notas', text: 'Conferiu notas fiscais e organizou as entregas de três regiões.' },
      { id: 'clientes', text: 'Respondeu clientes por telefone e e-mail sobre prazos e trocas.' },
      { id: 'inventario', text: 'Fez o inventário mensal do estoque.' }
    ]
  }
];

export const jobs: Job[] = [
  {
    id: 'financeiro',
    tab: 'Financeiro',
    title: 'Assistente financeiro',
    requirements: [
      { name: 'Contas a pagar', proof: ['contas a pagar'] },
      { name: 'Notas fiscais', proof: ['notas fiscais'] },
      { name: 'Excel', proof: ['Excel'] },
      { name: 'SAP', proof: [] }
    ],
    headline: 'Assistente Administrativa | Contas a pagar · Notas fiscais · Excel',
    summary:
      'Assistente administrativa com experiência em contas a pagar, conferência de notas fiscais e relatórios no Excel.',
    items: {
      'rede-lume': [
        {
          id: 'escritorio',
          text: 'Cuidou das contas a pagar e do atendimento a fornecedores de 40 lojas.'
        },
        { id: 'relatorio' },
        { id: 'treino' }
      ],
      'rota-norte': [
        { id: 'notas', text: 'Conferiu as notas fiscais das entregas de três regiões.' },
        { id: 'clientes' }
      ]
    }
  },
  {
    id: 'logistica',
    tab: 'Logística',
    title: 'Assistente de logística',
    requirements: [
      { name: 'Estoque', proof: ['estoque'] },
      { name: 'Entregas', proof: ['entregas'] },
      { name: 'Notas fiscais', proof: ['notas fiscais'] },
      { name: 'Roteirização', proof: [] }
    ],
    headline: 'Auxiliar de Logística e Assistente Administrativa | Estoque · Entregas',
    summary:
      'Experiência com estoque, entregas e conferência de notas fiscais, na logística e no escritório de uma rede de 40 lojas.',
    items: {
      'rede-lume': [
        {
          id: 'escritorio',
          text: 'Cuidou dos pedidos de estoque e do atendimento a fornecedores de 40 lojas.'
        },
        { id: 'treino' },
        { id: 'relatorio' }
      ],
      'rota-norte': [
        { id: 'inventario' },
        { id: 'notas', text: 'Organizou as entregas de três regiões e conferiu as notas fiscais.' }
      ]
    }
  },
  {
    id: 'atendimento',
    tab: 'Atendimento',
    title: 'Assistente de atendimento',
    requirements: [
      { name: 'Atendimento a clientes', proof: ['atendimento', 'clientes'] },
      { name: 'Telefone e e-mail', proof: ['telefone e e-mail'] },
      { name: 'Trocas', proof: ['trocas'] },
      { name: 'CRM', proof: [] }
    ],
    headline: 'Assistente Administrativa | Atendimento por telefone e e-mail',
    summary:
      'Assistente administrativa com experiência no atendimento a clientes e a fornecedores, por telefone e e-mail, sobre prazos e trocas.',
    items: {
      'rede-lume': [
        {
          id: 'escritorio',
          text: 'Cuidou do atendimento a fornecedores de 40 lojas, com contas a pagar e pedidos de estoque.'
        },
        { id: 'treino' },
        { id: 'relatorio' }
      ],
      'rota-norte': [{ id: 'clientes' }, { id: 'notas' }]
    }
  }
];

/** The job the rest of the page follows, from its text to the finished résumé. */
export const mainJob = jobs[0]!;

/** What the profile says in one item, and what the résumé for the job says instead. */
export function itemTexts(job: Job, id: string): { own: string; written: string } {
  const own = roles.flatMap(({ items }) => items).find((item) => item.id === id)?.text ?? '';
  const tailored = Object.values(job.items)
    .flat()
    .find((item) => item.id === id);
  return { own, written: tailored?.text ?? own };
}

/** The company where the profile proves a requirement, if there is one. */
export function provenAt({ proof }: Requirement): string | undefined {
  if (proof.length === 0) return undefined;
  return roles.find(({ items }) =>
    proof.every((words) => items.some(({ text }) => text.includes(words)))
  )?.company;
}
