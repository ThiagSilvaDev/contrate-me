import { describe, expect, it } from 'vitest';
import { ImproveBulletsInputSchema } from '@vitfolio/shared';
import { checkBulletSuggestions } from '../../services/ai/index.js';
import { unstatedQuantities } from '../../services/ai/stated-quantities.js';

interface Case {
  /** Fields of the record besides its bullets. */
  record?: object;
  notes: string;
  known?: string[];
  now?: Date;
  /** Honest rewrites, which reach the person. */
  takes?: string[];
  /** Rewrites with something the person did not state. */
  refuses?: string[];
}

/** Checks each text as a new bullet for the record and the notes. */
function check({ record = {}, notes, known = [], now, takes = [], refuses = [] }: Case) {
  const input = ImproveBulletsInputSchema.parse({
    record: { kind: 'experience', ...record },
    notes
  });
  const passes = (text: string) =>
    checkBulletSuggestions(
      { suggestions: [{ key: '', text, reason: '' }], questions: [] },
      input,
      known,
      now
    ).suggestions.length === 1;
  expect({
    refused: takes.filter((text) => !passes(text)),
    passed: refuses.filter(passes)
  }).toEqual({
    refused: [],
    passed: []
  });
}

describe('quantities in words', () => {
  it('reads parts of a large number', () => {
    check({
      notes: 'vendia planos',
      refuses: [
        'Faturou meio milhão em vendas.',
        'Faturou um quarto de milhão em vendas.',
        'Generated half a million in revenue.',
        'Generated a quarter of a million in revenue.',
        'Managed a couple hundred accounts.',
        'Managed several thousand accounts.'
      ]
    });
    check({ notes: 'faturei 500 mil', takes: ['Faturou meio milhão.', 'Faturou R$ 500 mil.'] });
    check({ notes: 'faturei meio milhão', takes: ['Faturou 500.000 no período.'] });
  });

  it('reads results told as a fraction or a multiple', () => {
    check({
      notes: 'grew revenue, aumentei a carteira',
      refuses: [
        'Increased revenue by a third.',
        'Increased revenue by a quarter.',
        'Cut a quarter of the costs.',
        'Increased revenue fivefold.',
        'Delivered a sixfold increase in revenue.',
        'Quintuplicou a carteira.'
      ]
    });
    check({
      notes: 'grew revenue 5x and cut 25% of the costs',
      takes: ['Increased revenue fivefold.', 'Cut costs by a quarter.']
    });
    check({
      notes: 'worked with a vendor in the last quarter',
      takes: ['Worked with a vendor audited by a third party in the last quarter.']
    });
  });

  it('reads an article before a unit of time as one of that unit', () => {
    check({
      notes: 'atendimento em 1 loja, helped customers',
      refuses: [
        'Atuou por uma década na loja.',
        'Atuou por um semestre na loja.',
        'Atuou por um ano na loja.',
        'Economizou um dia por semana.',
        'Foi promovido em um mês.',
        'Resolveu o problema numa semana.',
        'Worked there for one year.',
        'Worked there for over a decade.',
        'Finished the project in a week.'
      ]
    });
    check({
      notes: 'um ano de casa',
      takes: ['Atuou durante 1 ano.', 'Atuou há 12 meses no setor.', 'Atuou por um ano.'],
      refuses: ['Atuou durante um mês.', 'Atuou em uma loja por 1 semana.']
    });
    check({ notes: 'um ano e meio de casa', takes: ['Atuou por 18 meses.', 'Atuou por 1,5 ano.'] });
  });

  it('compares the whole length, not its first number', () => {
    check({
      notes: '2 filiais',
      refuses: ['Atuou por 2 anos e meio.', 'Atuou por 2 anos e 3 meses.']
    });
  });

  it('leaves articles alone everywhere else', () => {
    check({
      notes: 'handled 20 tickets per day, cuidava da equipe',
      takes: [
        'Handled 20 tickets a day.',
        'Handled 20 tickets of all kinds a day.',
        'Coordenou uma equipe e um projeto.',
        'Aprendeu um segundo idioma.',
        'Learned a second language.',
        'Trabalhou de segunda a sexta, a semana toda.',
        'Organizou um dia a dia intenso.',
        'Atendeu clientes ao meio-dia.'
      ]
    });
  });
});

describe('numbers that are part of a name', () => {
  it('do not count things', () => {
    check({
      notes:
        'suporte a windows 11, iso 9001, s3, office 365, turno 24h, lei 14.133, python 3, 5S, escala 12x36, 9º ano',
      takes: [
        'Prestou suporte ao Windows 11 e Office 365.',
        'Atuou em ambiente ISO 9001 e com a Lei nº 14.133.',
        'Atuou com a Lei Federal 14.133.',
        'Atuou em turno de 24 horas e em escala 12x36.',
        'Atuou em plantões de 12 horas.',
        'Escreveu serviços em Python 3 e aplicou 5S.',
        'Lecionou para o 9º ano.'
      ],
      refuses: [
        'Atendeu 11 chamados.',
        'Atendeu 365 usuários.',
        'Gerenciou 9001 itens.',
        'Atendeu a ISO e fechou 9.001 balancetes.',
        'Atendeu 24 clientes.',
        'Atendeu 3 filiais.',
        'Atendeu 5 filiais.',
        'Atendeu 36 leitos.',
        'Atendeu 9 turmas.',
        'Prestou suporte ao Windows 10.'
      ]
    });
  });

  it('still count when they do', () => {
    check({
      notes: 'treinei no sap 30 usuários, supported windows 11 rollout for 200 laptops',
      takes: ['Treinou 30 usuários no SAP.', 'Supported the Windows 11 rollout for 200 laptops.'],
      refuses: ['Migrated 11 servers.']
    });
  });

  it('end where the list of names ends', () => {
    check({
      notes: 'suporte a windows 7, 8 e 10, iso 9001, 30 por dia, art 5 da CF, sala 3',
      takes: [
        'Prestou suporte ao Windows 7, 8 e 10.',
        'Atendeu 30 chamados por dia.',
        'Atuou com base no art. 5º da CF.'
      ],
      refuses: ['Atendeu 8 clientes.', 'Atendeu 10 clientes.', 'Coordenou 3 salas.']
    });
  });

  it('may be joined by a hyphen or typed without the mark', () => {
    check({
      notes: 'arquivos em utf-8, 5S na fábrica, aula pro 9 ano',
      takes: ['Lecionou para o 9º ano.', 'Converteu arquivos para UTF-8.'],
      refuses: ['Atendeu 8 clientes.', 'Respondeu em 5 segundos.']
    });
  });

  it('do not reach the next sentence or line', () => {
    check({
      notes: 'suporte a windows. 30 por dia\nturma\n12 por sala',
      takes: ['Atendeu 30 chamados por dia.', 'Atendeu 12 alunos por sala.']
    });
  });

  it('are the same name with or without the space', () => {
    check({
      notes: 'did OAuth2 login, arquivos no s3',
      takes: [
        'Implemented OAuth 2.0 login.',
        'Implemented OAuth2 login.',
        'Guardou arquivos no S3.'
      ],
      refuses: ['Implemented OAuth 1.0 login.', 'Supported 2 offices.']
    });
    check({ notes: 'login com oauth 2.0', takes: ['Implementou login com OAuth2.'] });
  });
});

describe('years', () => {
  it('are not amounts, in the notes or in the period', () => {
    const texts = {
      takes: [
        'Leciona desde 2019.',
        'Lecionou de 2019 a 2021.',
        'Lecionou entre 2019 e 2021.',
        'Entre 2019 e 2021 coordenou a escola.',
        'Coordenou a escola no final de 2021.',
        'Lecionou inglês (2019–2021).'
      ],
      refuses: [
        'Atendeu 2019 alunos.',
        'Atendeu mais de 2021 estudantes.',
        'Atendeu um total de 2021.',
        'Alcançou receita de 2019.',
        'Atendeu entre 2019 e 2021 alunos.',
        'Corrigiu 2019 a 2021 provas.',
        'Arrecadou R$ 2021.',
        'Lecionou em 2018.'
      ]
    };
    check({ notes: 'aulas de inglês de 2019 a 2021', ...texts });
    check({ notes: 'aulas', record: { startDate: '2019-03', endDate: '2021-12' }, ...texts });
  });

  it('are the same in any date format', () => {
    check({
      notes: 'desde 10/3/21, moved on 04/25/2022',
      takes: ['Atua desde março de 2021.', 'Atua desde 10/03/2021.', 'Moved in April 2022.'],
      refuses: ['Atua desde 11/03/2021.', 'Coordenou 10 pessoas.']
    });
  });

  it('go with every month of a range', () => {
    check({
      notes: 'projeto de março a julho de 2020',
      takes: [
        'Conduziu o projeto de março de 2020 a julho de 2020.',
        'Conduziu o projeto (mar–jul/2020).'
      ],
      refuses: ['Conduziu o projeto de abril a julho de 2020.', 'Conduziu-o em maio de 2020.']
    });
  });

  it('are still years next to what was measured in them', () => {
    check({
      notes: 'coordenei a loja em 2021',
      takes: [
        'Superou a meta de 2021.',
        'Superou as vendas de 2021.',
        'Coordenou a loja durante 2021.',
        'Em 2021 clientes novos chegaram à loja.'
      ],
      refuses: ['Atendeu mais de 2021 em um só lugar.', 'Percorreu 2021 km.']
    });
  });

  it('are what the person wrote when they do count', () => {
    check({
      notes: 'corrigi 2019 provas da turma de 2020',
      takes: ['Corrigiu 2019 provas.', 'Corrigiu provas da turma de 2020.'],
      refuses: ['Corrigiu provas em 2019.', 'Corrigiu 2020 provas.']
    });
  });
});

describe('currency', () => {
  it('is part of the amount', () => {
    check({
      notes: 'economizei R$ 10 mil',
      takes: ['Economizou R$ 10.000.', 'Economizou 10 mil reais.', 'Economizou 10 mil por mês.'],
      refuses: [
        'Economizou US$ 10 mil.',
        'Economizou € 10 mil.',
        'Economizou 10 mil dólares.',
        'Economizou 10 mil horas.',
        'Atendeu 10 mil clientes.'
      ]
    });
  });

  it('may be left out by the person, but not where they counted things', () => {
    check({
      notes: 'orçamento de 1,5 milhão, atendi 10 mil clientes',
      takes: ['Geriu orçamento de R$ 1,5 milhão.', 'Geriu orçamento de R$ 1.500.000.'],
      refuses: ['Economizou R$ 10 mil.', 'Geriu orçamento de US$ 1,5 milhão.']
    });
  });
});

describe('large numbers', () => {
  it('add up through every scale', () => {
    check({
      notes: 'vendi 1 milhão e 200 mil, comprei mil novecentos e vinte itens',
      takes: ['Vendeu 1.200.000 no ano.', 'Vendeu R$ 1,2 milhão.', 'Comprou 1.920 itens.']
    });
    check({
      notes: 'raised two hundred fifty thousand dollars from a hundred and five donors',
      takes: ['Raised $250k from 105 donors.'],
      refuses: ['Raised $200k.', 'Raised money from 100 donors.']
    });
    check({
      notes: 'faturei R$ 10 mil e 300 clientes novos',
      takes: ['Faturou R$ 10.000 com 300 clientes novos.'],
      refuses: ['Faturou R$ 10.300.']
    });
  });
});

describe('what the number is of', () => {
  it('may be money without a currency, but not a measure', () => {
    check({
      notes: '2 milhões economizados, 40 mil km rodados',
      takes: ['Economizou R$ 2 milhões.', 'Percorreu 40.000 km.'],
      refuses: ['Economizou R$ 40 mil.', 'Economizou ¥ 2 milhões.']
    });
  });

  it('may be how often, which is no result', () => {
    check({
      notes: 'ia 3 vezes por semana, visitava 2x ao dia, liderei 4 times',
      takes: [
        'Visitou clientes três vezes por semana.',
        'Fez a ronda duas vezes ao dia.',
        'Liderou quatro equipes.'
      ],
      refuses: ['Triplicou as visitas.', 'Dobrou as vendas.', 'Ficou 4 vezes mais rápido.']
    });
    check({
      notes: 'sales up 3x, support 24/7',
      takes: ['Tripled sales.', 'Provided support 24 hours a day, 7 days a week.'],
      refuses: ['Served 24 clients.', 'Hired 7 people.']
    });
  });
});

describe('the period of the record', () => {
  it('is the same period in another date format', () => {
    check({
      record: { startDate: '2020-01', endDate: '2020-07' },
      notes: 'estágio',
      takes: [
        'Estagiou de 01/2020 a 07/2020.',
        'Estagiou de jan/2020 a jul/2020.',
        'Estagiou de janeiro a julho de 2020.',
        'Interned from January 2020 to July 2020.'
      ],
      refuses: ['Estagiou desde 03/2020.', 'Estagiou desde março de 2020.']
    });
  });

  it('gives its length in whole months or years, with or without the last month', () => {
    check({
      record: { startDate: '2020-01', endDate: '2020-07' },
      notes: 'estágio',
      takes: ['Estagiou por 6 meses.', 'Estagiou por seis meses.', 'Estagiou por 7 meses.'],
      refuses: ['Estagiou por 5 meses.', 'Estagiou por 7 anos.', 'Atendeu 6 clientes.']
    });
    check({
      record: { startDate: 'Mar 2019', endDate: 'Dez 2021' },
      notes: 'aulas',
      takes: ['Lecionou por 2 anos.', 'Lecionou por 2 anos e 9 meses.', 'Lecionou por dois anos.'],
      refuses: ['Lecionou por 3 anos.', 'Lecionou por 2 anos e 3 meses.']
    });
    check({
      record: { startDate: '2018', endDate: '2023' },
      notes: 'aulas',
      takes: ['Lecionou por 5 anos.'],
      refuses: ['Lecionou por 6 anos.', 'Lecionou por 5 meses.']
    });
  });

  it('has no length when one date is less precise than the other', () => {
    check({
      record: { startDate: '2018', endDate: '03/2023' },
      notes: 'aulas',
      refuses: ['Lecionou por 4 anos.', 'Lecionou por 5 anos.']
    });
  });

  it('lasts until today for a current job, only when the clock is given', () => {
    const job = { record: { startDate: '2022-03', isCurrent: true }, notes: 'aulas' };
    const text = 'Leciona há 4 anos.';
    check({ ...job, now: new Date(2026, 4, 10), takes: [text], refuses: ['Leciona há 5 anos.'] });
    check({ ...job, refuses: [text] });
  });
});

describe('ranges and compounds', () => {
  it('share the size, the currency and the percent sign', () => {
    check({
      notes: 'atendia de 3 a 5 mil clientes, ticket entre R$ 2 e 4 milhões, desconto de 10 a 15%',
      takes: [
        'Atendeu de 3.000 a 5.000 clientes.',
        'Atendeu 3-5 mil clientes.',
        'Atendeu três a cinco mil clientes.',
        'Geriu tickets de R$ 2 milhões a R$ 4 milhões.',
        'Deu descontos de 10% a 15%.'
      ],
      refuses: ['Atendeu 3 clientes por dia.', 'Atendeu 5 clientes.', 'Atendeu 10 clientes.']
    });
  });

  it('share nothing when the ends are written in full or are two things', () => {
    check({
      notes: 'turmas de 800 a 2 mil alunos, cadastrei 10 mil e 3 gerentes aprovaram',
      takes: ['Atendeu turmas de 800 a 2.000 alunos.', 'Cadastrou 10.000, com 3 gerentes.'],
      refuses: ['Cadastrou 10.003.']
    });
    check({ notes: 'em 2019 corrigi 2021 provas', refuses: ['Corrigiu de 2019 a 2021 provas.'] });
  });

  it('share after "entre", and the currency goes with them', () => {
    check({
      notes: 'entre 3 e 5 mil clientes, between US$ 2 and 4 million, de 10 a 20 mil peças',
      takes: ['Atendeu de 3.000 a 5.000 clientes.', 'Managed US$ 4 million.'],
      refuses: ['Atendeu 3 clientes.', 'Economizou R$ 10 mil.']
    });
  });

  it('add up', () => {
    check({
      notes: 'vendi 2 mil e 500 peças',
      takes: ['Vendeu 2.500 peças.', 'Vendeu duas mil e quinhentas peças.'],
      refuses: ['Vendeu 500 peças.', 'Vendeu 2 mil peças.']
    });
    check({
      notes: 'equipe de 3 pessoas e 5 mil clientes',
      takes: ['Liderou 3 pessoas e atendeu 5.000 clientes.']
    });
  });
});

describe('tool names in rough notes', () => {
  it('do not mistake an ordinary word for a tool', () => {
    check({
      notes: 'taught math, helped students',
      known: ['excel'],
      takes: [
        'Helped students excel in math.',
        'Kept the campaign from sapping, or letting it sap, morale.'
      ],
      refuses: [
        'Built grade reports in Excel.',
        'Lançou notas no SAP.',
        // Only words a rewrite may use on its own need the capital letter.
        'Publicou o site com docker.'
      ]
    });
  });

  it('take the everyday name for the full one', () => {
    check({
      notes: 'usei node, fiz telas no next, banco mongo, arquivos no s3',
      known: ['node.js', 'nodejs', 'javascript', 'js'],
      takes: [
        'Desenvolveu com Node.js.',
        'Criou telas com Next.js.',
        'Usou MongoDB.',
        'Guardou arquivos no AWS S3.'
      ],
      refuses: ['Desenvolveu com JavaScript.', 'Criou telas com Vue.js.']
    });
    check({ notes: 'planned the next sprint', refuses: ['Built the site with Next.js.'] });
  });
});

describe('any text', () => {
  const unstated = (text: string) => unstatedQuantities(text, [text], { dates: [], months: [] });

  it('states its own quantities', () => {
    for (const text of [
      'de 3 a 5 mil clientes em 2 anos e meio, 24/7, 12x36, 1/3 e 1:1',
      'R$ 2 e 4 milhões de 2019 a 2021, desde 10/03/2021, dez/2020, 9º ano',
      'meio milhão, um terço, dobrou, centenas, 3x por semana, Windows 11, S3, 5S, v1.2.3',
      'half a million, two thirds, fivefold, twice a week, in a year, $10k, 1st'
    ]) {
      expect(unstated(text)).toEqual([]);
    }
  });

  it('is read however long and repetitive it is', () => {
    for (const part of ['mil ', '1 mil e ', 'vinte e ', 'março a ', '1.', '- nº . ']) {
      expect(unstated(part.repeat(5000))).toEqual([]);
    }
  });
});

describe('figures the person did not work out', () => {
  it('stay refused, even when they follow from the others', () => {
    check({
      notes: 'batia 110% da meta, 4 turmas de 35 alunos, reduzi de 10 para 5 dias',
      refuses: [
        'Ficou 10% acima da meta.',
        'Lecionou para 140 alunos.',
        'Reduziu o prazo pela metade.'
      ]
    });
  });
});
