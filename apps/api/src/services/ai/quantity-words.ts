/*
 * The Portuguese and English words that `quantities.ts` reads. All in lower case; a group is a
 * text with words separated by spaces.
 */

const list = (group: string) => group.split(' ').filter(Boolean);
const set = (...groups: string[]): ReadonlySet<string> => new Set(groups.flatMap(list));
const map = <T>(...groups: [group: string, value: T][]): ReadonlyMap<string, T> =>
  new Map(groups.flatMap(([group, value]) => list(group).map((word) => [word, value] as const)));
/** Groups whose values go up by `step`. */
const rising = (first: number, step: number, ...groups: string[]) =>
  groups.map((group, index): [string, number] => [group, first + index * step]);

// Numbers

export const NUMBER_WORDS = map(
  ...rising(1, 1, 'um uma one', 'dois duas two', 'três tres three', 'quatro four', 'cinco five'),
  ...rising(6, 1, 'seis six', 'sete seven', 'oito eight', 'nove nine', 'dez ten', 'onze eleven'),
  ...rising(12, 1, 'doze twelve', 'treze thirteen', 'quatorze catorze fourteen', 'quinze fifteen'),
  ...rising(16, 1, 'dezesseis sixteen', 'dezessete seventeen', 'dezoito eighteen'),
  ...rising(19, 1, 'dezenove nineteen', 'vinte twenty'),
  ...rising(30, 10, 'trinta thirty', 'quarenta forty', 'cinquenta fifty', 'sessenta sixty'),
  ...rising(70, 10, 'setenta seventy', 'oitenta eighty', 'noventa ninety', 'cem cento'),
  ...rising(200, 100, 'duzentos duzentas', 'trezentos trezentas', 'quatrocentos quatrocentas'),
  ...rising(500, 100, 'quinhentos quinhentas', 'seiscentos seiscentas', 'setecentos setecentas'),
  ...rising(800, 100, 'oitocentos oitocentas', 'novecentos novecentas')
);

export const SHORT_SCALES = map(['k', 1e3], ['mi mm m', 1e6], ['bi bn', 1e9]);

/** `vague` is the size the word tells when no number comes before it: "dezenas de clientes". */
export const SCALES = map(
  ['dezena dezenas', { size: 10, vague: 'dozens' }],
  ['dúzia dúzias duzia duzias dozen dozens', { size: 12, vague: 'dozens' }],
  ['centena centenas hundred hundreds', { size: 100, vague: 'hundreds' }],
  ['mil milhar milhares thousand thousands', { size: 1e3, vague: 'thousands' }],
  ['milhão milhao milhões milhoes million millions', { size: 1e6, vague: 'millions' }],
  ['bilhão bilhao bilhões bilhoes billion billions', { size: 1e9, vague: 'billions' }]
);

/** Parts of a scale: "meio milhão", "a quarter of a million". */
export const PARTS = map(['meio meia half', 0.5], ['quarto quarter', 0.25]);

/** "um quarto" is also a room, so in Portuguese only "terço" is read as a fraction. */
export const DENOMINATORS = map(
  ['terço terços third thirds', 3],
  ['quarter quarters', 4],
  ['fifth fifths', 5]
);

/** The start of verbs such as "dobrou", "triplicado" and "quadrupled". */
export const MULTIPLIED = map(
  ...rising(2, 1, 'dobr dupl doubl', 'tripl', 'quadrupl', 'quintupl', 'sextupl'),
  ['decupl', 10]
);

// Units

export interface TimeUnit {
  /** Months and days do not convert into each other. */
  base: 'second' | 'day' | 'month';
  size: number;
  /** "3 mês" is no duration, and "um anos" neither. */
  form: 'singular' | 'plural' | 'short';
}
const timeUnit = (
  base: TimeUnit['base'],
  size: number,
  singular: string,
  plural: string,
  short = ''
): [string, TimeUnit][] => [
  [singular, { base, size, form: 'singular' }],
  [plural, { base, size, form: 'plural' }],
  [short, { base, size, form: 'short' }]
];
export const TIME_UNITS = map(
  ...timeUnit('second', 1, 'segundo second', 'segundos seconds', 's'),
  ...timeUnit('second', 60, 'minuto minute', 'minutos minutes', 'min mins'),
  ...timeUnit('second', 3600, 'hora hour', 'horas hours', 'h hs hr hrs'),
  ...timeUnit('day', 1, 'dia day', 'dias days'),
  ...timeUnit('day', 7, 'semana week', 'semanas weeks'),
  ...timeUnit('day', 15, 'quinzena', 'quinzenas'),
  ...timeUnit('month', 1, 'mês mes month', 'meses months'),
  ...timeUnit('month', 2, 'bimestre', 'bimestres'),
  ...timeUnit('month', 3, 'trimestre quarter', 'trimestres quarters'),
  ...timeUnit('month', 6, 'semestre semester', 'semestres semesters'),
  ...timeUnit('month', 12, 'ano year', 'anos years', 'yr yrs'),
  ...timeUnit('month', 120, 'década decada decade', 'décadas decadas decades')
);

/** "$" alone may be any dollar, or reais typed in a hurry. */
export const CURRENCIES = map(
  ['r$ brl reais', 'BRL'],
  ['us$ u$ usd dólares dolares dollars', 'USD'],
  ['€ eur euros', 'EUR'],
  ['£ gbp', 'GBP'],
  ['$', '$']
);

/** One or two letters glued to a number make a name ("5S", "3D"), except for these measures. */
export const MEASURES = set('kg g m km cm mm l ml t ha kb mb gb tb w kw v hz ms px pt p un pc');

// What a number is next to

/** Numbers after these words name a thing instead of counting: "Windows 11", "ISO 9001". */
export const LABELLED = set(
  'windows win office microsoft dynamics python java php android ios angular vue react node html',
  'css oauth web indústria industria industry versão versao version covid iso iec nbr abnt nr',
  'ohsas lei decreto norma portaria resolução resolucao artigo art sala turma loja filial linha',
  'nível nivel fase etapa nota level phase grade unit'
);
/** What may come between the word and its number: "Lei Federal nº 14.133". */
export const LABEL_FILLERS = set('federal estadual municipal complementar server nº n no º °');

/** Words that end like the plural of something counted, and are not. */
export const NOT_COUNTED = set(
  'mais menos após apos antes depois através atraves pelos pelas esses essas estes estas seus',
  'suas meus minhas nossos nossas todos todas várias varias vários varios três tres mensais',
  'anuais semanais across versus plus less this thus always sometimes',
  // "2 milhões economizados" is money.
  'economizados investidos arrecadados captados faturados gastos'
);

/**
 * After "total de" or "mais de", a number like 2021 is an amount. Not after "meta de" or
 * "vendas de", which usually tell the year; "receita de" is a choice for the safe side.
 */
export const MEASURED = set(
  'total soma receita faturamento lucro mais menos cerca perto acima abaixo revenue profit sum'
);
export const APPROXIMATE = set('than over about around nearly almost quase approximately');

/** These join the two ends of a range; "e" does so only after "entre" or a currency. */
export const RANGE = set('a ao à até ate to - – — ou or para pra');

/** After one of these, "a week" is a length; in "20 tickets a week" it is a rate. */
export const LENGTH_BEFORE = set(
  'for in within over under after than about almost nearly around only just saved'
);
