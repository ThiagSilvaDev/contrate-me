import { describe, expect, it } from 'vitest';
import { groundImportedProfile, importedProfileSchema } from '../../services/ai/index.js';
import { completion, FLASH, mockService } from './ai-fixtures.js';

const CV = `[NAME]
Engenheira de Software | Backend
[LOCATION] • [EMAIL]

RESUMO
Engenheira com 8 anos de experiência em APIs.

EXPERIÊNCIA
Acme Tecnologia — Engenheira de Soft-
ware Sênior
São Paulo, SP | Março de 2021 – o momento
• Reduziu a latência em 40% com Redis e JS.
Beta | Estágio | 2018-2019

PROJETOS
PulseMetrics ([LINK_1])
• Painel com 2.500 usuários. Repositório: [LINK_2]

HABILIDADES
Linguagens: JavaScript, C++, Go

FORMAÇÃO
bacharelado em Direito, USP, 2010 - 2014

IDIOMAS
Inglês avançado`;

const ground = (answer: object, cv = CV) =>
  groundImportedProfile(importedProfileSchema.parse(answer), cv);

describe('Importing a CV', () => {
  it('sends the text as data and gives the long answer room', async () => {
    const { service, create } = mockService(completion({ summary: 'APIs.' }));
    await service.importProfile(CV, FLASH);
    const [request] = create.mock.calls[0] as [
      { max_tokens: number; messages: { role: string; content: string }[] }
    ];
    expect(JSON.parse(request.messages[1]!.content)).toEqual({ cvText: CV });
    expect(request.max_tokens).toBe(16384);
  });

  it('asks again for the whole answer when it was cut off', async () => {
    const cut = completion({ summary: 'APIs.' });
    cut.choices[0]!.finish_reason = 'length';
    const { service, create } = mockService(cut, completion({ summary: 'APIs.' }));
    expect(await service.importProfile(CV, FLASH)).toMatchObject({ summary: 'APIs.' });
    const [{ messages }] = create.mock.calls[1] as [{ messages: { content: string }[] }];
    expect(messages.at(-1)!.content).toContain('Redo the whole task');
  });

  it('accepts an answer with missing, null and numeric fields', () => {
    const result = ground({
      headline: null,
      experiences: [{ company: 'Beta', role: 'Estágio', startDate: 2018 }]
    });
    expect(result.experiences[0]).toMatchObject({
      company: 'Beta',
      location: '',
      startDate: '2018',
      isCurrent: false,
      bullets: [],
      unverified: []
    });
    expect(result.projects).toEqual([]);
  });

  it('accepts what the CV says over a line break, in another case or spelling', () => {
    const result = ground({
      experiences: [
        {
          company: 'ACME TECNOLOGIA',
          role: 'Engenheira de Software Sênior',
          location: 'São Paulo, SP',
          startDate: 'Março 2021',
          endDate: 'o momento',
          isCurrent: false,
          bullets: ['Reduziu a latência em 40% com Redis e JS.']
        }
      ],
      projects: [{ name: 'PulseMetrics', techStack: ['JavaScript'] }],
      educations: [{ institution: 'USP', degree: 'bacharelado', fieldOfStudy: 'Direito' }]
    });
    expect(result.experiences).toEqual([
      {
        company: 'ACME TECNOLOGIA',
        role: 'Engenheira de Software Sênior',
        location: 'São Paulo, SP',
        startDate: 'Março 2021',
        endDate: '',
        isCurrent: true,
        bullets: [
          { content: 'Reduziu a latência em 40% com Redis e JS.', unverified: [], elsewhere: [] }
        ],
        unverified: []
      }
    ]);
    expect(result.projects[0]!.techStack).toEqual(['JavaScript']);
    expect(result.educations[0]!.degree).toBe('Bacharelado');
    expect(result.leftOut).toEqual([]);
  });

  it('drops items, skills and dates that are not in the CV, and says which', () => {
    const result = ground({
      headline: 'Especialista em Cloud',
      experiences: [
        { company: 'Google', role: 'CTO', startDate: '2015' },
        { company: 'Beta', role: 'Estágio', startDate: 'Jan 2018', endDate: '12/2020' }
      ],
      projects: [{ name: 'Projeto X', bullets: ['Fez algo.'] }],
      skillCategories: [{ name: 'Linguagens', skills: ['JavaScript', 'C', 'C++', 'Kubernetes'] }],
      certifications: [{ name: 'AWS Solutions Architect' }],
      languages: [{ name: 'Alemão', proficiency: 'fluente' }]
    });
    expect(result.headline).toBe('');
    // The month was made up, the year was not.
    expect(result.experiences).toEqual([
      expect.objectContaining({ company: 'Beta', startDate: '2018', endDate: '' })
    ]);
    expect(result.projects).toEqual([]);
    expect(result.skillCategories).toEqual([{ name: 'Linguagens', skills: ['JavaScript', 'C++'] }]);
    expect(result.leftOut).toEqual([
      'Google · CTO',
      'Projeto X',
      'AWS Solutions Architect',
      'Alemão',
      'C',
      'Kubernetes'
    ]);
  });

  it('marks the numbers and words of a text that the CV does not have', () => {
    const result = ground({
      summary: 'Engenheira com 10 anos de experiência em APIs.',
      experiences: [
        {
          company: 'Acme Tecnologia',
          role: 'Diretora',
          isCurrent: true,
          bullets: ['Reduziu a latência em 60% com Kafka.', 'Reduziu a latência em 40% com Redis.']
        }
      ]
    });
    expect(result.unverified).toEqual(['summary']);
    expect(result.experiences[0]!.unverified).toEqual(['role']);
    expect(result.experiences[0]!.bullets.map(({ unverified }) => unverified)).toEqual([
      ['60%', 'Kafka'],
      []
    ]);
  });

  it('keeps the addresses of a project, and only those of the CV', () => {
    const [project] = ground({
      projects: [
        {
          name: 'PulseMetrics ([LINK_1])',
          links: ['[LINK_9]', 'https://inventado.com'],
          bullets: ['Painel com 2.500 usuários.', 'Repositório: [LINK_2]']
        }
      ]
    }).projects;
    expect(project).toMatchObject({ name: 'PulseMetrics', links: ['[LINK_1]', '[LINK_2]'] });
    expect(project!.bullets.map(({ content }) => content)).toEqual(['Painel com 2.500 usuários.']);
  });

  it('splits a paragraph too long for one bullet, without losing any of it', () => {
    const sentence = 'Reduziu a latência com Redis para usuários em painel de APIs. ';
    const paragraph = sentence.repeat(30).trim();
    const [first, ...rest] = ground({
      experiences: [{ company: 'Beta', bullets: [`• ${paragraph}`] }]
    }).experiences[0]!.bullets.map(({ content }) => content);
    expect(first!.length).toBeLessThanOrEqual(800);
    expect(first!.endsWith('.')).toBe(true);
    expect(rest.length).toBeGreaterThan(0);
  });

  it('puts skills without a heading of the CV in one category', () => {
    const result = ground({
      skillCategories: [
        { name: 'Backend moderno', skills: ['Go', 'golang'] },
        { name: '', skills: ['C++', 'Go'] }
      ]
    });
    expect(result.skillCategories).toEqual([{ name: 'Habilidades', skills: ['Go', 'C++'] }]);
  });

  it('does not take the digits of a placeholder for a number of the CV', () => {
    const cv = 'Beta\n[LINK_7] Estágio';
    const result = ground({ experiences: [{ company: 'Beta', bullets: ['Estágio com 7.'] }] }, cv);
    expect(result.experiences[0]!.bullets[0]!.unverified).toEqual(['7']);
  });
});

const TWO_JOBS = `EXPERIÊNCIA
Acme | Engenheira de Software
Março 2021 – Atual
• Reduziu a latência em 40% com Redis.
Beta | Analista de Suporte
jan/18 – dez/2020
• Atendeu 2.500 clientes por mês.

FORMAÇÃO
Bacharelado em Direito
USP, 2010 - 2014`;
const acme = { company: 'Acme', role: 'Engenheira de Software' };
const beta = { company: 'Beta', role: 'Analista de Suporte' };

describe('Checking each item against its own part of the CV', () => {
  it('accepts facts in the part that names the item, with a month in another spelling', () => {
    const { experiences, educations } = ground(
      {
        experiences: [
          {
            ...acme,
            startDate: 'Mar 2021',
            isCurrent: true,
            bullets: ['Reduziu a latência em 40% com Redis.']
          },
          {
            ...beta,
            startDate: 'Jan 2018',
            endDate: '12/2020',
            bullets: ['Atendeu 2.500 clientes por mês.']
          }
        ],
        educations: [
          {
            institution: 'USP',
            degree: 'Bacharelado',
            fieldOfStudy: 'Direito',
            startDate: '2010',
            endDate: '2014'
          }
        ]
      },
      TWO_JOBS
    );
    expect(experiences).toMatchObject([
      { startDate: 'Mar 2021', endDate: '', isCurrent: true, unverified: [] },
      { startDate: 'Jan 2018', endDate: '12/2020', isCurrent: false, unverified: [] }
    ]);
    expect(experiences.flatMap(({ bullets }) => bullets)).toMatchObject([
      { unverified: [], elsewhere: [] },
      { unverified: [], elsewhere: [] }
    ]);
    expect(educations[0]!.unverified).toEqual([]);
  });

  it('marks dates, figures and texts taken from another job, and keeps them', () => {
    const { experiences } = ground(
      {
        experiences: [
          {
            ...acme,
            startDate: 'jan/18',
            isCurrent: true,
            bullets: ['Atendeu 2.500 clientes por mês.']
          },
          {
            ...beta,
            startDate: 'Março 2021',
            isCurrent: true,
            bullets: ['Atendeu 40% clientes por mês.']
          }
        ]
      },
      TWO_JOBS
    );
    expect(experiences).toMatchObject([
      { startDate: 'jan/18', isCurrent: true, unverified: ['startDate'] },
      { startDate: 'Março 2021', isCurrent: true, unverified: ['startDate', 'isCurrent'] }
    ]);
    expect(experiences[0]!.bullets[0]!.elsewhere).toContain('2.500');
    expect(experiences[1]!.bullets[0]).toMatchObject({ unverified: [], elsewhere: ['40%'] });
  });

  it('marks a date that had to be shortened or left blank', () => {
    const { experiences } = ground(
      {
        experiences: [
          { ...acme, startDate: 'Abr 2021', isCurrent: true },
          { ...beta, startDate: 'Jan 2018', endDate: 'Mar 1999' }
        ]
      },
      TWO_JOBS
    );
    expect(experiences).toMatchObject([
      { startDate: '2021', unverified: ['startDate'] },
      { startDate: 'Jan 2018', endDate: '', unverified: ['endDate'] }
    ]);
  });

  it('marks an ongoing job the CV does not call so, and one it does', () => {
    const cv = TWO_JOBS.replace('– Atual', '– Dez 2022') + '\nSistema atual em produção.';
    expect(
      ground({ experiences: [{ ...acme, startDate: 'Março 2021', isCurrent: true }] }, cv)
        .experiences[0]
    ).toMatchObject({ isCurrent: false, endDate: '', unverified: ['endDate'] });
    expect(
      ground({ experiences: [{ ...acme, startDate: 'Março 2021' }] }, TWO_JOBS).experiences[0]
    ).toMatchObject({ isCurrent: false, unverified: ['isCurrent'] });
  });

  it('marks a role that was put in another company', () => {
    const { experiences } = ground(
      {
        experiences: [
          { company: 'Acme', role: beta.role, isCurrent: true },
          { company: 'Beta', role: acme.role }
        ]
      },
      TWO_JOBS
    );
    expect(experiences.map(({ unverified }) => unverified)).toEqual([['role'], ['role']]);
  });

  it('tells the roles of one company apart', () => {
    const cv = `RESUMO
Atuo na Acme como Tech Lead desde 2019.

EXPERIÊNCIA PROFISSIONAL
Acme
São Paulo, SP
Tech Lead
Jan 2021 – Presente
Principais atividades:
• Liderou 7 pessoas.
Engenheira de Software
Mar 2019 – Dez 2020
Principais atividades:
• Criou 12 APIs.`;
    const { experiences } = ground(
      {
        experiences: [
          {
            company: 'Acme',
            role: 'Tech Lead',
            location: 'São Paulo, SP',
            startDate: 'Jan 2021',
            isCurrent: true,
            bullets: ['Liderou 7 pessoas.']
          },
          {
            ...acme,
            location: 'São Paulo, SP',
            startDate: 'Mar 2019',
            endDate: 'Dez 2020',
            bullets: ['Criou 12 APIs.']
          }
        ]
      },
      cv
    );
    expect(experiences.map(({ unverified }) => unverified)).toEqual([[], []]);
    expect(experiences.map(({ bullets }) => bullets[0]!.elsewhere)).toEqual([[], []]);
    const moved = ground(
      {
        experiences: [
          { company: 'Acme', role: 'Tech Lead' },
          { ...acme, startDate: 'Jan 2021', bullets: ['Criou 7 APIs.'] }
        ]
      },
      cv
    );
    expect(moved.experiences[1]).toMatchObject({
      unverified: ['startDate'],
      bullets: [{ elsewhere: ['7'] }]
    });
  });

  describe('Roles of one company when a title contains the other', () => {
    const senior = {
      company: 'Acme',
      role: 'Analista Sênior',
      location: '',
      startDate: '2022',
      endDate: '',
      isCurrent: true,
      bullets: ['Manteve 300 lojas.']
    };
    const junior = {
      company: 'Acme',
      role: 'Analista',
      location: '',
      startDate: '2019',
      endDate: '2021',
      isCurrent: false,
      bullets: ['Montou 45 painéis.']
    };
    const LAYOUTS = {
      'the company once': `Acme
Analista Sênior
2022 - atual
• Manteve 300 lojas.
Analista
2019 - 2021
• Montou 45 painéis.`,
      'the shorter title first': `Acme
Analista
2019 - 2021
• Montou 45 painéis.
Analista Sênior
2022 - atual
• Manteve 300 lojas.`,
      'LinkedIn, with the title in the headline too': `Analista | Dados | SQL
Resumo
Analista com foco em dados.
Experiência
Acme
5 anos 2 meses
Analista Sênior
janeiro de 2022 - Present (2 anos 11 meses)
Recife, Pernambuco, Brasil
Manteve 300 lojas.
Analista
novembro de 2019 - dezembro de 2021 (2 anos 2 meses)
Florianópolis, Santa Catarina, Brasil
Montou 45 painéis.`,
      'the company in each title': `Acme | Analista Sênior | 2022 - atual
• Manteve 300 lojas.
Acme | Analista | 2019 - 2021
• Montou 45 painéis.`,
      'the first title beside the company': `Acme — Analista Sênior (2022 - atual)
• Manteve 300 lojas.
Analista (2019 - 2021)
• Montou 45 painéis.`,
      'the whole time beside the company': `Acme | 2019 - atual
Analista Sênior | 2022 - atual
• Manteve 300 lojas.
Analista | 2019 - 2021
• Montou 45 painéis.`,
      'the period before the title, in one line': `Acme
2022 - atual | Analista Sênior
• Manteve 300 lojas.
2019 - 2021 | Analista
• Montou 45 painéis.`,
      'the company below the title': `Analista Sênior
Acme
2022 - atual
• Manteve 300 lojas.
Analista
Acme
2019 - 2021
• Montou 45 painéis.`,
      'the period above each title': `Acme
2022 - atual
Analista Sênior
• Manteve 300 lojas.
2019 - 2021
Analista
• Montou 45 painéis.`,
      'the shorter title in a text of the longer one': `Acme
Analista Sênior
2022 - atual
• Manteve 300 lojas.
• Apoiou cada analista novo.
• Escreveu guias.
Analista
2019 - 2021
• Montou 45 painéis.`
    };
    const check = (cv: string, experiences: (typeof senior)[]) =>
      ground({ experiences }, `EXPERIÊNCIA\n${cv}\nBeta\nVendedora\n2015 - 2016`).experiences.map(
        ({ role, unverified, bullets }) => ({
          role,
          unverified,
          elsewhere: bullets.flatMap((bullet) => [...bullet.elsewhere, ...bullet.unverified])
        })
      );

    describe.each(Object.entries(LAYOUTS))('%s', (_layout, cv) => {
      it.each([
        ['in the order of the CV', [senior, junior]],
        ['in another order', [junior, senior]]
      ])('accepts what each role has, %s', (_order, items) => {
        expect(check(cv, items)).toEqual(
          items.map(({ role }) => ({ role, unverified: [], elsewhere: [] }))
        );
      });

      it('marks the dates and the texts of the other role', () => {
        const { startDate, endDate, isCurrent } = senior;
        const dates = check(cv, [
          { ...senior, startDate: '2019', endDate: '2021', isCurrent: false },
          { ...junior, startDate, endDate, isCurrent }
        ]);
        expect(dates[0]!.unverified).toContain('endDate');
        expect(dates[1]!.unverified).toEqual(['startDate', 'isCurrent']);

        const texts = check(cv, [
          { ...senior, bullets: junior.bullets },
          { ...junior, bullets: senior.bullets }
        ]);
        expect(texts[0]!.elsewhere).toContain('45');
        expect(texts[1]!.elsewhere).toContain('300');

        const roles = check(cv, [
          { ...senior, role: junior.role },
          { ...junior, role: senior.role }
        ]);
        expect(roles.map(({ unverified }) => unverified.length > 0)).toEqual([true, true]);
      });
    });

    it('marks the place of the other role', () => {
      const cv = LAYOUTS['LinkedIn, with the title in the headline too'];
      const places = [
        { ...senior, location: 'Recife, Pernambuco, Brasil' },
        { ...junior, location: 'Florianópolis, Santa Catarina, Brasil' }
      ] as const;
      expect(check(cv, [...places]).map(({ unverified }) => unverified)).toEqual([[], []]);
      expect(
        check(cv, [
          { ...places[0], location: places[1].location },
          { ...places[1], location: places[0].location }
        ]).map(({ unverified }) => unverified)
      ).toEqual([['location'], ['location']]);
    });

    it('does not take the headline for the title of a job, in a CV without headings', () => {
      const cv = `[NAME]
Analista | Dados
Atuo na Acme como Analista Sênior.
${LAYOUTS['the company once']}`;
      const swapped = { ...senior, startDate: '2019', endDate: '2021', isCurrent: false };
      const flags = (items: (typeof senior)[]) =>
        ground({ experiences: items }, cv).experiences.map(({ unverified }) => unverified);
      expect(flags([senior, junior])).toEqual([[], []]);
      expect(
        flags([swapped, { ...junior, startDate: '2022', endDate: '', isCurrent: true }])
      ).toEqual([
        ['startDate', 'endDate'],
        ['startDate', 'isCurrent']
      ]);
    });

    it('finds the shorter title when the longer one was not answered', () => {
      expect(check(LAYOUTS['the company once'], [junior])).toEqual([
        { role: 'Analista', unverified: [], elsewhere: [] }
      ]);
    });
  });

  it('tells two courses of one school apart when a name contains the other', () => {
    const cv = `FORMAÇÃO
UTFPR
Engenharia de Computação
2010 - 2015
Computação
2016 - 2017`;
    const { educations } = ground(
      {
        educations: [
          {
            institution: 'UTFPR',
            fieldOfStudy: 'Engenharia de Computação',
            startDate: '2010',
            endDate: '2017'
          },
          {
            institution: 'UTFPR',
            fieldOfStudy: 'Computação',
            startDate: '2010',
            endDate: '2017'
          }
        ]
      },
      cv
    );
    expect(educations.map(({ unverified }) => unverified)).toEqual([['endDate'], ['startDate']]);
  });

  it('finds the period above the names, where a layout has it', () => {
    const cv = `EXPERIÊNCIA
2015 – 2018
Analista de Suporte
Beta
• Atendeu 300 lojas da Gama.
2014 – 2015
Estagiária
Gama
• Montou 20 redes em 2013.`;
    const { experiences } = ground(
      {
        experiences: [
          { ...beta, startDate: '2015', endDate: '2018', bullets: ['Atendeu 300 lojas da Gama.'] },
          { company: 'Gama', role: 'Estagiária', startDate: '2014', endDate: '2018' }
        ]
      },
      cv
    );
    expect(experiences.map(({ unverified }) => unverified)).toEqual([[], ['endDate']]);
    expect(experiences[0]!.bullets[0]!.elsewhere).toEqual([]);
  });

  it('tells two periods of the same job apart', () => {
    const cv = `EXPERIÊNCIA
Acme | Vendedora
2015 – 2016
• Vendeu 10 carros.
Acme | Vendedora
2019 – 2020
• Vendeu 25 motos.`;
    const job = { company: 'Acme', role: 'Vendedora' };
    const { experiences } = ground(
      {
        experiences: [
          { ...job, startDate: '2015', endDate: '2016', bullets: ['Vendeu 10 carros.'] },
          { ...job, startDate: '2019', endDate: '2020', bullets: ['Vendeu 10 motos.'] }
        ]
      },
      cv
    );
    expect(experiences.map(({ unverified }) => unverified)).toEqual([[], []]);
    expect(experiences.map(({ bullets }) => bullets[0]!.elsewhere)).toEqual([[], ['10']]);
  });

  it('checks projects, courses and languages in the same way', () => {
    const cv = `PROJETOS
Rotas ([LINK_1])
Feito com Python em 2022
Painel ([LINK_2])
Feito com React em 2023
CERTIFICAÇÕES
Scrum Master - Scrum.org (2020)
Cloud Practitioner - Amazon (2022)
IDIOMAS
Inglês - Avançado
Espanhol - Básico`;
    const result = ground(
      {
        projects: [
          { name: 'Rotas', techStack: ['Python'], startDate: '2022', links: ['[LINK_1]'] },
          { name: 'Painel', techStack: ['Python'], startDate: '2022', links: ['[LINK_1]'] }
        ],
        certifications: [
          { name: 'Scrum Master', issuer: 'Scrum.org', issueDate: '2020' },
          { name: 'Cloud Practitioner', issuer: 'Scrum.org', issueDate: '2020' }
        ],
        languages: [
          { name: 'Inglês', proficiency: 'Avançado' },
          { name: 'Espanhol', proficiency: 'Avançado' }
        ]
      },
      cv
    );
    expect(result.projects.map(({ unverified }) => unverified)).toEqual([
      [],
      ['techStack', 'startDate', 'links']
    ]);
    expect(result.certifications.map(({ unverified }) => unverified)).toEqual([
      [],
      ['issuer', 'issueDate']
    ]);
    expect(result.languages.map(({ unverified }) => unverified)).toEqual([[], ['proficiency']]);
  });
});
