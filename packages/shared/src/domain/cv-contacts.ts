import { EMAIL_PROVIDER, findEmails } from './cv-emails.js';
import { foldCharacters, replaceFolded } from './cv-fold.js';
import {
  contactLines,
  isContactHeading,
  isReferencesHeading,
  isSectionHeading
} from './cv-headings.js';
import {
  carriesName,
  decodeSafely,
  guessName,
  isRoleWord,
  nameWordPattern,
  namePatterns,
  nameWords
} from './cv-name.js';
import { normalizeSearchText } from './formatting.js';
import { MONTH_NAME, ORDINAL } from './resume-date.js';

/*
 * Takes the personal data out of a CV before its text goes to an AI provider. Contacts are
 * returned so the person can confirm them; identity documents are discarded. Everything is
 * found by pattern, so it is best effort. Two rules make up for the patterns that miss:
 *
 * - Where a CV has its contacts (the top, a contact section, a footer, a line that starts with
 *   "Tel:"), whatever still looks like a contact in the end goes too. Too much is better than too
 *   little there, since the person reviews the contacts. In the rest of the CV only a sure
 *   match is taken, because what is lost there is not seen.
 * - Only a contact from those places, or one that carries the name of the person, is offered as
 *   theirs. That of a reference or of another project is hidden all the same.
 */

/** Contact data found in a CV; an empty string is something it does not have. */
export interface CvContacts {
  fullName: string;
  email: string;
  phone: string;
  location: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
}

export interface CvLink {
  /** What stands for the address in the redacted text, such as `[LINK_1]`. */
  placeholder: string;
  url: string;
}

export interface RedactedCv {
  /** The CV with a placeholder where each piece of personal data was. */
  text: string;
  contacts: CvContacts;
  /** Addresses that are not a contact, such as a project's page: no one has to lose them. */
  links: CvLink[];
  /** What each placeholder stood for; empty for the data that is discarded. */
  hidden: Readonly<Record<string, string>>;
}

export interface RedactCvOptions {
  /** Names already known to be the person's, such as the one in their profile. */
  knownNames?: readonly string[];
}

const KINDS = [
  'NAME',
  'EMAIL',
  'PHONE',
  'LOCATION',
  'LINKEDIN',
  'GITHUB',
  'WEBSITE',
  'LINK',
  'ADDRESS',
  'DOCUMENT',
  'POSTAL_CODE',
  'BIRTH_DATE',
  'PERSONAL'
] as const;
type Kind = (typeof KINDS)[number];

/** Found only to be dropped: a résumé needs none of it and the app does not store it. */
const DISCARDED: ReadonlySet<Kind> = new Set([
  'ADDRESS',
  'DOCUMENT',
  'POSTAL_CODE',
  'BIRTH_DATE',
  'PERSONAL'
]);

const PLACEHOLDER = new RegExp(`\\[(?:${KINDS.join('|')})(?:_\\d+)?\\]`, 'g');
const LINK_PLACEHOLDER = /\[LINK_\d+\]/g;

/** Whose a contact is: found where contacts are, carrying the person's name, or anyone's. */
type Owner = 'contacts' | 'name' | 'unknown';
const OWNER_RANK: Readonly<Record<Owner, number>> = { contacts: 2, name: 1, unknown: 0 };

/** Hands out one placeholder per value, so the same address always reads the same. */
class Placeholders {
  readonly hidden: Record<string, string> = {};
  readonly #byKind = new Map<Kind, Map<string, string>>();
  readonly #offered = new Map<Kind, { value: string; rank: number }>();

  /** `key` tells two spellings of the same value apart from two values. */
  hide(kind: Kind, value: string, key = normalizeSearchText(value)): string {
    const known = this.#byKind.get(kind) ?? new Map<string, string>();
    this.#byKind.set(kind, known);
    const existing = known.get(DISCARDED.has(kind) ? '' : key);
    if (existing) return existing;
    const position = known.size + 1;
    const token = kind === 'LINK' || position > 1 ? `[${kind}_${position}]` : `[${kind}]`;
    known.set(DISCARDED.has(kind) ? '' : key, token);
    this.hidden[token] = DISCARDED.has(kind) ? '' : value;
    return token;
  }

  has(kind: Kind, key: string): boolean {
    return this.#byKind.get(kind)?.has(key) ?? false;
  }

  /** Hides a contact and, when it is the person's, remembers the first one of its kind. */
  offer(kind: Kind, value: string, owner: Owner, key?: string): string {
    const token = this.hide(kind, value, key);
    const rank = OWNER_RANK[owner];
    if (rank > (this.#offered.get(kind)?.rank ?? 0)) this.#offered.set(kind, { value, rank });
    return token;
  }

  offered(kind: Kind): string {
    return this.#offered.get(kind)?.value ?? '';
  }

  links(): CvLink[] {
    return Object.entries(this.hidden)
      .filter(([token]) => token.startsWith('[LINK_'))
      .map(([placeholder, url]) => ({ placeholder, url }));
  }
}

/* -------------------------------------------------------------------------- Lines */

interface Line {
  /** Where a CV has its contacts; everything that looks like one is the person's. */
  isContact: boolean;
  /** Names a contact or a document in the middle of the CV, whoever it belongs to. */
  isLabelled: boolean;
  /** The line before is only the name of a network, such as "LinkedIn". */
  network: string;
  /** Whose the contacts of the line are. */
  owner: Owner;
}

interface Context {
  tokens: Placeholders;
  /** The person's names: the one in the CV and those already known. */
  names: readonly string[];
}

const CONTACT_LABEL =
  /^(?:[•*-]\s*)?(?:e-?mails?|tel(?:efones?)?|fones?|cel(?:ular(?:es)?)?|whats(?:app)?|phone|contatos?|contact|linkedin|skype|endere[cç]o|address|cep|cpf|c\.p\.f\.?|rg|(?:data de )?(?:nascimento|anivers[aá]rio)|date of birth|birth ?da(?:te|y)|d\.?o\.?b\.?)\s*[:-]/i;
const STREET_LINE =
  /^(?:[•*-]\s*)?(?:rua|r\.|av\.|avenida|alameda|travessa|rodovia|pra[cç]a)\s+\p{Lu}[^|•]*\d/iu;
const NETWORKS =
  'linkedin|git ?hub|gitlab|instagram|insta|facebook|twitter|telegram|skype|discord|behance|dribbble|medium|tiktok|youtube|kaggle|lattes';
/** Networks whose name with a handle can only be a contact, in any part of the CV. */
const PRIVATE_NETWORK = /^(?:linkedin|skype|telegram)$/i;
const NETWORK_LINE = new RegExp(`^(?:[•*-]\\s*)?(${NETWORKS})\\s*[:-]?$`, 'i');

/** Outside the places of contacts, a handle is the person's when it carries their name. */
const ownerOf = (handle: string, owner: Owner, names: readonly string[]): Owner =>
  owner === 'unknown' && carriesName(handle, names) ? 'name' : owner;

/** One kind of personal data taken out of a line. */
type Redact = (line: string, info: Line, context: Context) => string;

/* ----------------------------------------------------------------------- Addresses */

const DOMAIN_ENDINGS =
  'com|br|dev|io|net|org|app|me|tech|co|ai|info|site|online|xyz|page|design|blog|pt|eu|us|uk|ar|cc|art|studio|digital|cloud|link|ly|ee|gl|gg|bio';
const ADDRESS = new RegExp(
  `(?:https?:\\/\\/|www\\.)[^\\s<>"'|•]+|(?<![\\p{L}\\d@._/-])(?:(?:[a-z\\d](?:[a-z\\d-]*[a-z\\d])?\\.)+(?:${DOMAIN_ENDINGS})|lnkd\\.in)(?![\\p{L}\\d_-])(?:\\/[^\\s<>"'|•,;]*)?`,
  'giu'
);
/** Names of technologies and products that read like an address. */
const NOT_AN_ADDRESS =
  /^(?:(?:asp|vb|ado|ml|paint)\.net|(?:socket|draw|crates|engine|agar)\.io|(?:booking|monday|salesforce|amazon|mercadolivre)\.com(?:\.br)?|last\.fm|about\.me)$/i;
/** Hosts that serve one person's pages under their own name. */
const PERSONAL_HOST =
  /\.(?:github\.io|gitlab\.io|vercel\.app|netlify\.app|pages\.dev|web\.app|herokuapp\.com|wixsite\.com|wordpress\.com|carrd\.co)$/i;
const SOCIAL_HOST =
  /(?:^|\.)(?:linkedin|instagram|facebook|fb|twitter|x|tiktok|threads|youtube|discord|telegram|t)\.(?:com|net|me|gg)$/i;
const LINK_LABEL =
  /(?:site|web ?site|portf[oó]lio|blog|github|linkedin|demo|link|url|reposit[oó]rio|repo|acesse|dispon[ií]vel em|c[oó]digo)\s*:?\s*$/i;
const PORTFOLIO_LABEL = /portf[oó]lio\s*:?\s*$/i;

interface Address {
  written: string;
  host: string;
  /** Path parts, without the query. */
  path: string[];
}

function readAddress(written: string): Address {
  const [location = ''] = written.replace(/^https?:\/\//i, '').split(/[?#]/);
  const [host = '', ...path] = location.split('/');
  return {
    written,
    host: host.toLowerCase().replace(/^www\./, ''),
    path: path.filter(Boolean)
  };
}

/** Leaves the punctuation of the sentence out of the address before it. */
function splitTrailing(match: string): [address: string, rest: string] {
  let end = match.length;
  while (end > 0) {
    const last = match[end - 1]!;
    const address = match.slice(0, end);
    const unopened =
      (last === ')' && !address.includes('(')) || (last === ']' && !address.includes('['));
    if (!/[.,;:!?}]/.test(last) && !unopened) break;
    end -= 1;
  }
  return [match.slice(0, end), match.slice(end)];
}

const isLinkedInPerson = ({ host, path }: Address) =>
  /(?:^|\.)linkedin\.com$/.test(host) && /^(?:in|pub)$/i.test(path[0] ?? '') && Boolean(path[1]);
const isGitHubPerson = ({ host, path }: Address) => host === 'github.com' && path.length === 1;

const formatWhatsApp = ({ host, written }: Address): string => {
  if (host !== 'wa.me' && !/(?:^|\.)whatsapp\.com$/.test(host)) return '';
  const digits = /\d{10,15}/.exec(written)?.[0];
  return digits ? `+${digits}` : '';
};

const redactAddresses: Redact = (line, { isContact, owner }, { tokens, names }) =>
  replaceFolded(line, ADDRESS, (match) => {
    const [written, rest] = splitTrailing(match[0]);
    const address = readAddress(written);
    if (!address.host.includes('.')) return undefined;
    const before = foldCharacters(line.slice(0, match.index));
    const explicit = /^(?:https?:\/\/|www\.)/i.test(written) || address.path.length > 0;
    if (NOT_AN_ADDRESS.test(address.host) && !/^https?:/i.test(written)) return undefined;
    if (!explicit && !isContact && !PERSONAL_HOST.test(address.host) && !LINK_LABEL.test(before)) {
      return undefined;
    }
    // What is left of an email that no pattern put together.
    if (EMAIL_PROVIDER.test(address.host) && !address.path.length) {
      return tokens.hide('PERSONAL', '') + rest;
    }
    const phone = formatWhatsApp(address);
    if (phone) return tokens.offer('PHONE', phone, owner, phoneKey(phone)) + rest;
    if (isLinkedInPerson(address)) {
      const person = decodeSafely(address.path[1]!).toLowerCase();
      return tokens.offer('LINKEDIN', written, ownerOf(person, owner, names), person) + rest;
    }
    if (isGitHubPerson(address)) {
      const person = address.path[0]!.toLowerCase();
      const personOwner = ownerOf(person, owner, names);
      // An organization, or someone else: an address like any other, for the item it is in.
      if (personOwner !== 'unknown' || tokens.has('GITHUB', person)) {
        return tokens.offer('GITHUB', written, personOwner, person) + rest;
      }
    }
    const personal =
      (isContact && !SOCIAL_HOST.test(address.host) && !isRepository(address)) ||
      PORTFOLIO_LABEL.test(before);
    const key = `${address.host}/${address.path.join('/')}`.toLowerCase();
    if (personal && [written, ''].includes(tokens.offered('WEBSITE'))) {
      return tokens.offer('WEBSITE', written, 'contacts', key) + rest;
    }
    return tokens.hide('LINK', written, key) + rest;
  });

const REPOSITORY_HOST = /(?:^|\.)(?:github\.com|gitlab\.com|bitbucket\.org)$/i;

const isRepository = ({ host, path }: Address) => REPOSITORY_HOST.test(host) && path.length > 1;

/** Whether an address is where a project's code lives, rather than its page. */
export function isRepositoryUrl(url: string): boolean {
  return REPOSITORY_HOST.test(readAddress(url.trim()).host);
}

/* ------------------------------------------------------- Profiles without an address */

const HANDLE = '[\\p{L}\\d][\\p{L}\\d._%-]{2,60}';
/** "LinkedIn: maria-silva", "GitHub @maria", "Skype - maria.silva", "LinkedIn: /in/maria". */
const NAMED_PROFILE = new RegExp(
  `(?<![\\p{L}\\d])((${NETWORKS})(?:\\s*[:|(-]\\s*|\\s+(?=@|\\/?in\\/)|(?=\\/)))(@|\\/?in\\/|\\/)?(${HANDLE})\\/?(?=\\s*(?:$|[|•,;)\\]]|-\\s| {2}))`,
  'giu'
);
const BARE_LINKEDIN = /(?<![\p{L}\d./])\/?in\/([\p{L}\d%_-]{4,60})\/?/giu;
const HANDLE_ALONE = new RegExp(`^(@|\\/?in\\/)?(${HANDLE})\\/?$`, 'iu');
/** What people write beside the name of a network instead of their own. */
const NOT_A_HANDLE = new RegExp(
  `^(?:${NETWORKS}|e-?mail|whatsapp|dispon[ií]vel|links?|aqui|here|perfil|profile|portf[oó]lio|clique|projetos?|projects?|site|www|https?)$`,
  'iu'
);

function redactProfile(
  network: string,
  mark: string,
  handle: string,
  { owner }: Line,
  { names, tokens }: Context
): string | undefined {
  // A capital letter and nothing else is the name of something: "LinkedIn - Marketing".
  const isHandle = mark || /^\p{Ll}|[\d._-]/u.test(handle) || carriesName(handle, names);
  if (!isHandle || NOT_A_HANDLE.test(handle)) return undefined;
  const whose = ownerOf(handle, owner, names);
  if (/linkedin/i.test(network)) {
    return tokens.offer(
      'LINKEDIN',
      `linkedin.com/in/${handle}`,
      whose,
      decodeSafely(handle).toLowerCase()
    );
  }
  if (/^git ?hub$/i.test(network) && /^[a-z\d-]+$/i.test(handle)) {
    return tokens.offer('GITHUB', `github.com/${handle}`, whose, handle.toLowerCase());
  }
  return tokens.hide('PERSONAL', '');
}

const redactProfiles: Redact = (line, info, context) => {
  const { isContact, network } = info;
  if (isContact && network) {
    const alone = HANDLE_ALONE.exec(foldCharacters(line));
    if (alone) return redactProfile(network, alone[1] ?? '', alone[2]!, info, context) ?? line;
  }
  const named = replaceFolded(line, NAMED_PROFILE, (match, written) => {
    const [, label, name, mark = '', handle] = match;
    // In the middle of the CV "LinkedIn: anúncios" is a subject; "LinkedIn: joao-souza" is not.
    const isSure =
      PRIVATE_NETWORK.test(name!) && label!.includes(':') && (mark || /[\d._-]/.test(handle!));
    if (!isContact && !isSure) return undefined;
    const profile = redactProfile(name!, mark, handle!, info, context);
    return profile && written.slice(0, label!.length) + profile;
  });
  if (!isContact) return named;
  return replaceFolded(named, BARE_LINKEDIN, ([, handle]) =>
    redactProfile('linkedin', 'in/', handle!, info, context)
  );
};

/* ---------------------------------------------------------------- Documents and dates */

const DAY = `\\d{1,2}(?:${ORDINAL}|[ºªo])?`;
const MONTH = `(?:${MONTH_NAME})(?!\\p{L})`;
const FULL_DATE = [
  '\\d{1,2} ?[/.-] ?\\d{1,2} ?[/.-] ?\\d{2,4}',
  '\\d{4}-\\d{2}-\\d{2}',
  `${DAY} (?:(?:de|of) )?\\p{L}{3,9}\\.?,? (?:de )?\\d{4}`,
  `\\p{L}{3,9}\\.? ${DAY},? \\d{4}`
].join('|');
const DAY_AND_MONTH = `\\d{1,2}[/.-]\\d{1,2}|${DAY} (?:(?:de|of) )?${MONTH}|${MONTH}\\.? ${DAY}`;
const birthDate = (dates: string) =>
  new RegExp(
    `(?<![\\p{L}\\d])((?:data de )?(?:nascimento|nascid[oa](?: em)?|nasc\\.?|dn|d\\.?o\\.?b\\.?|date of birth|birth ?date|born(?: on| in)?(?: the)?)\\s*[:-]?\\s*)(?:${dates})(?!\\d)`,
    'giu'
  );
const BIRTH_DATE = birthDate(FULL_DATE);
/** "Born in 1994" is about the person only where the contacts are; a product is born too. */
const SHORT_BIRTH_DATE = birthDate(
  `${FULL_DATE}|\\d{1,2}[/.-]\\d{4}|${DAY_AND_MONTH}|\\d{4}(?![/.-]\\d)`
);
/** Companies and campaigns have one too: only a date that ends there is the person's. */
const BIRTHDAY = new RegExp(
  `(?<![\\p{L}\\d])((?:anivers[aá]rio|birthday)\\s*[:-]\\s*|(?<=(?:^|[|•·,;]) {0,2})(?:anivers[aá]rio|birthday) )(?:${FULL_DATE}|${DAY_AND_MONTH})(?=\\s*(?:$|[|•·,;.)]))`,
  'giu'
);
/** A whole date in the header is a birth date when its year is one of an adult's. */
const HEADER_DATE =
  /(?<![\d/.-])(?:\d{1,2}[/.-]\d{1,2}[/.-]|\d{1,2}[ºo]? de \p{L}{3,9} de )(?:19[3-9]\d|200\d)(?![\d/-])/giu;
/** In English only when it is alone: "since March 14, 2005" is about a job. */
const ENGLISH_HEADER_DATE = new RegExp(
  `(?<=(?:^|[|•·,;(]) {0,2})(?:${DAY} (?:of )?${MONTH}\\.?,?|${MONTH}\\.? ${DAY},?) (?:19[3-9]\\d|200\\d)(?= {0,2}(?:$|[|•·,;)]))`,
  'giu'
);

/** Digits, and what people write between them. */
const digits = (min: number, max = min) => `\\d(?:[ ./-]{0,3}\\d){${min - 1},${max - 1}}`;
/**
 * Documents by their label, each with the digits it has: "PIS 1.650 milhões" is a tax and
 * "nit 2023 2024" is nothing.
 */
const LABELLED_DOCUMENTS = [
  [`c\\.? ?p\\.? ?f\\.?(?:\\/mf)?`, digits(11)],
  ['pis(?:\\/pasep)?|pasep|nis|nit', digits(11)],
  ['cnh|carteira de habilita[cç][aã]o|driver.?s licen[cs]e', `[a-z]{0,2}${digits(7, 11)}`],
  ['t[ií]tulo de eleitor', digits(10, 12)],
  ['ctps|carteira de trabalho', digits(6, 13)],
  ['passaporte|passport', '[a-z]{1,2}\\d{6,8}|\\d{8,9}'],
  ['ssn|nif', digits(9)],
  ['r\\.?g\\.?|identidade', `[a-z]{0,2}-?${digits(6, 11)}(?:[ -]?x)?`]
].map(
  ([label, value]) =>
    new RegExp(
      `(?<![\\p{L}\\d])((?:${label})\\s*(?:n(?:[º°o]|umber|[uú]mero|\\.)*|number|n[uú]mero)?\\s*[:-]?\\s*)(${value})(?![\\d])(?:\\s*[-/]?\\s*(?:ssp|detran|sds|pc)(?:\\s*[/-]?\\s*[a-z]{2}(?![a-z]))?)?`,
      'giu'
    )
);
const TAX = /^(?:pis|pasep)/i;

const CPF = /(?<![\d.-])\d{3}\.\d{3}\.\d{3}([ ./-]{1,3})\d{2}(?![\d-])/g;
/** Without its dots it is any code, unless the check digits are right. */
const BARE_CPF = /(?<![\p{L}\d.,/-])\d{11}(?![\p{L}\d/]|[.,-]\d)/gu;
const RG = /(?<![\d.-])\d{1,2}\.\d{3}\.\d{3}-[\dxX](?![\d-])/g;
const POSTAL_CODE =
  /(?<![\p{L}\d])cep\s*[:-]?\s*\d{2}\.?\d{3}[ -]{0,3}\d{3}(?!\d)|(?<![\d.,/-])\d{2}\.?\d{3}-\d{3}(?![\d-])/giu;
const PERSONAL_LABEL =
  /(?<![\p{L}\d])((?:estado civil|nacionalidade|naturalidade|filia[cç][aã]o|nome d[ao] (?:m[aã]e|pai)|sexo|g[eê]nero|idade|age|marital status|nationality|gender)\s*:\s*)[^|•·;\n]+/giu;
const AGE =
  /(?<!\d)(?:1[4-9]|[2-9]\d) anos(?= de idade(?!\p{L})|\s*(?:$|[,|•·;.-]))|(?<![\p{L}\d])(?:idade|age)\s*[:-]?\s*\d{2}(?!\d)/giu;
/** Words that come with an age. */
const CIVIL_STATUS =
  /(?<!\p{L})(?:brasileir|portugues|solteir|casad|divorciad|viuv|separad|uniao estavel)/u;

/** Whether the years after a text are how long something took: "há 12 anos", "aged 11 anos". */
function isDuration(before: string, line: string): boolean {
  const word = /(\S+)\s*$/.exec(before.slice(-40))?.[1];
  if (!word || /^tenho$/i.test(word)) return false;
  if (/^(?:h[aá]|faz|por|de)$/iu.test(word)) return true;
  if (CIVIL_STATUS.test(normalizeSearchText(line))) return false;
  return word.endsWith(':') || /^\p{Ll}/u.test(word);
}

/** Whether the two last digits of a CPF are the ones the others give. */
function isCpf(written: string): boolean {
  const numbers = [...digitsOf(written)].map(Number);
  if (numbers.every((number) => number === numbers[0])) return false;
  const check = (length: number) => {
    const sum = numbers
      .slice(0, length)
      .reduce((total, number, index) => total + number * (length + 1 - index), 0);
    return ((sum * 10) % 11) % 10;
  };
  return numbers[9] === check(9) && numbers[10] === check(10);
}

const redactDocuments: Redact = (line, { isContact, isLabelled }, { tokens }) => {
  const hide = (kind: Kind) => () => tokens.hide(kind, '');
  const labelled = (kind: Kind) => (match: RegExpExecArray, written: string) =>
    written.slice(0, match[1]!.length) + tokens.hide(kind, '');
  const isPersonal = isContact || isLabelled;
  let result = replaceFolded(
    line,
    isPersonal ? SHORT_BIRTH_DATE : BIRTH_DATE,
    labelled('BIRTH_DATE')
  );
  if (isPersonal) result = replaceFolded(result, BIRTHDAY, labelled('BIRTH_DATE'));
  for (const pattern of LABELLED_DOCUMENTS) {
    result = replaceFolded(result, pattern, (match, written) => {
      const value = match[2]!;
      if (isPeriod(digitsOf(value)) || (TAX.test(written) && isAmount(value))) return undefined;
      return labelled('DOCUMENT')(match, written);
    });
  }
  result = replaceFolded(result, CPF, ([written, gap]) =>
    isPersonal || gap === '-' || isCpf(written) ? tokens.hide('DOCUMENT', '') : undefined
  );
  result = replaceFolded(result, BARE_CPF, ([written]) =>
    // A mobile number can pass by chance, and is a contact to offer.
    isCpf(written) && !(AREA_CODES.has(written.slice(0, 2)) && written[2] === '9')
      ? tokens.hide('DOCUMENT', '')
      : undefined
  );
  result = replaceFolded(result, RG, hide('DOCUMENT'));
  result = replaceFolded(result, POSTAL_CODE, hide('POSTAL_CODE'));
  if (!isContact) return result;
  result = replaceFolded(result, PERSONAL_LABEL, labelled('PERSONAL'));
  result = replaceFolded(result, HEADER_DATE, hide('BIRTH_DATE'));
  result = replaceFolded(result, ENGLISH_HEADER_DATE, hide('BIRTH_DATE'));
  return replaceFolded(result, AGE, ({ index, 0: written }) =>
    /anos$/i.test(written) &&
    !/^ de idade/i.test(result.slice(index + written.length)) &&
    isDuration(result.slice(0, index), result)
      ? undefined
      : tokens.hide('PERSONAL', '')
  );
};

/* -------------------------------------------------------------------------- Phones */

const AREA_CODES = new Set(
  (
    '11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 ' +
    '51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 ' +
    '91 92 93 94 95 96 97 98 99'
  ).split(' ')
);

const LABELLED_PHONE =
  /(?<![\p{L}\d])((?:tel(?:efones?)?|fone|cel(?:ular(?:es)?)?|whats(?:app)?)\s*[.:-]*\s*|(?:phone|mobile|contato)\s*(?::\s*|(?=[(+])))(\+?\(?\d[\d\s().-]{6,20}\d)/giu;
const INTERNATIONAL_PHONE =
  /(?<![\p{L}\d+])\+\d{1,3}[ .-]{0,2}(?:\(\d{1,4}\)|\d{1,4})(?:[ .-]{0,2}\d{1,5}){1,4}(?!\d)/gu;
/** Area code, the extra 9 of mobile numbers when there is one, and two groups of four. */
const BRAZILIAN_PHONE =
  /(?<![\d.,/+-])(?:55[ .-]{0,3})?(\( ?0?(\d{2}) ?\)|0?([1-9]\d))([ .-]{0,3})(9[ .-]?)?(\d{4})([ .-]{0,3})(\d{4})(?![\d/]|[.,-]\d)/g;
const BARE_MOBILE = /(?<![\d.,/+-])9[ .]?\d{4}[ .-]\d{4}(?![\d/]|[.,-]\d)/g;

/** "(512) 555-0147" and "512.555.0147". */
const AMERICAN_PHONE =
  /(?<![\d.,/+-])(?:1[ .-])?(?:\([2-9]\d{2}\)|[2-9]\d{2})[ .-]{0,2}[2-9]\d{2}[ .-]\d{4}(?![\d/]|[.,-]\d)/g;
/** "912 345 678", which reads like an amount when it is not alone. */
const THREE_BY_THREE = /(?<![\d.,/+-] ?)[2-9]\d{2} \d{3} \d{3}(?![\d/]| ?[.,-]?\d)/g;
const PHONE_LABEL =
  /(?:(?<!\p{L})(?:tel(?:efones?|em[oó]vel)?|fones?|cel(?:l|ular(?:es)?)?|whats(?:app)?|phone|mobile|conta(?:c?to)s?|contact)\.?\s{0,2}[:-]?|(?<!\p{L})[mtpc]:)\s{0,2}$/iu;

/** Whether a value is all there is between two separators, or comes after "Tel:". */
const isAlone = (line: string, start: number, end: number): boolean => {
  const before = line.slice(Math.max(0, start - 40), start);
  return (
    (/(?:^|[|•·,;/]|\s-)\s{0,3}$/.test(start <= 40 ? before : `x${before}`) ||
      PHONE_LABEL.test(before)) &&
    /^\s{0,3}(?:$|[|•·,;/]|-\s)/.test(line.slice(end, end + 5))
  );
};

const isYear = (value: string) => /^(?:19|20)\d{2}$/.test(value);
/** "2019-2023" is a period, however much it looks like a landline. */
const isPeriod = (value: string) =>
  value.length === 8 && isYear(value.slice(0, 4)) && isYear(value.slice(4));
/** "10 000 000" and "+1.200.000" are amounts. */
const isAmount = (value: string) =>
  /^(?:\+?\d{1,3}(?:[.,]\d{3})+|\d{1,3}(?: \d{3})+)$/.test(value.trim());
const digitsOf = (value: string) => value.replace(/\D/g, '');

/** The same number with and without the country code is one phone. */
function phoneKey(phone: string): string {
  const value = digitsOf(phone).replace(/^0/, '');
  return value.length >= 12 && value.startsWith('55') ? value.slice(2) : value;
}

const redactPhones: Redact = (line, { isContact, owner }, { tokens }) => {
  const hide = (phone: string) => tokens.offer('PHONE', phone.trim(), owner, phoneKey(phone));
  let result = replaceFolded(line, LABELLED_PHONE, (match, written) => {
    const phone = match[2]!;
    const { length } = digitsOf(phone);
    return length >= 8 && length <= 15 && !isPeriod(digitsOf(phone)) && !isAmount(phone)
      ? written.slice(0, match[1]!.length) + hide(written.slice(match[1]!.length))
      : undefined;
  });
  result = replaceFolded(result, INTERNATIONAL_PHONE, (match, written) => {
    const { length } = digitsOf(match[0]);
    return length >= 10 && length <= 15 && !isAmount(match[0]) ? hide(written) : undefined;
  });
  result = replaceFolded(result, BRAZILIAN_PHONE, (match, written) => {
    const [, area, inside, outside, gap, mobile, first, middle, last] = match;
    if (!AREA_CODES.has(inside ?? outside ?? '')) return undefined;
    if (mobile || area!.startsWith('(')) return hide(written);
    if (/^[01]/.test(first!) || (isYear(first!) && isYear(last!))) return undefined;
    // Ten digits in a row may be any code; next to the contacts they are a phone.
    return gap || middle || isContact ? hide(written) : undefined;
  });
  result = replaceFolded(result, BARE_MOBILE, (match, written) =>
    match[0].includes('-') || isContact ? hide(written) : undefined
  );
  if (!isContact) return result;
  result = replaceFolded(result, AMERICAN_PHONE, (_match, written) => hide(written));
  return replaceFolded(result, THREE_BY_THREE, ({ index }, written) =>
    isAlone(result, index, index + written.length) ? hide(written) : undefined
  );
};

/* ------------------------------------------------------------------------ Location */

const STATES = 'AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO';
const COUNTRIES =
  'Brasil|Brazil|Portugal|Argentina|Chile|Uruguai|Uruguay|Paraguai|Colômbia|Colombia|México|Mexico|Espanha|Spain|Estados Unidos|United States|USA|EUA|Canadá|Canada|Reino Unido|United Kingdom|Irlanda|Ireland|Alemanha|Germany|França|France|Itália|Italy|Holanda|Netherlands';
/** Any dash, for the patterns that keep a part of what they find. */
const DASH = '\\u2010-\\u2015\\u2212-';
const PLACE = "\\p{Lu}[\\p{L}'’.-]{1,30}(?: (?:d[aeo]s? )?\\p{Lu}[\\p{L}'’.-]{1,30}){0,4}";
/** "Recife - PE", "Recife/PE, Brasil", "Lisboa, Portugal" or "São Paulo, São Paulo, Brasil". */
const CITY = new RegExp(
  `(?<![\\p{L}\\d[])${PLACE}(?:\\s*[,/${DASH}]\\s*(?:${STATES})(?![\\p{L}])(?:\\s*[,/${DASH}]\\s*(?:Brasil|Brazil))?|(?:, ${PLACE})?,\\s*(?:${COUNTRIES})(?![\\p{L}]))`,
  'gu'
);
const LOCATION_LABEL = new RegExp(
  `(?<![\\p{L}\\d])((?:endere[cç]o|localiza[cç][aã]o|localidade|cidade|resid[eê]ncia|address|location)\\s*[:${DASH}]\\s*|(?:reside(?:nte)? em|based in)\\s+)([^|•·;[\\]]+)`,
  'iu'
);
const STREET =
  /(?<![\p{L}\d])(?:rua|r\.|av\.|avenida|alameda|al\.|travessa|tv\.|rodovia|estrada|pra[cç]a|quadra|qd\.?)\s+[^|•·;[\]]+/iu;
/** Written in small letters, with a capital or in capitals; the names around them must not be. */
const anyCase = (words: string): string =>
  words
    .split(' ')
    .flatMap((word) => [
      word,
      word.replace(/^./, (letter) => letter.toUpperCase()),
      word.toUpperCase()
    ])
    .join('|');
const UNIT = `(?:${anyCase('bloco bl conjunto conj cj casa lote lt quadra qd apto apt ap apartamento')})(?!\\p{L})\\.?`;
const NAME = "\\p{Lu}[\\p{L}'’.-]*";
const NAMES = `${NAME}(?: (?:d[aeo]s? |e )?${NAME}){0,5}`;
const ENGLISH_STREET = `(?:${anyCase('street st avenue ave road rd boulevard blvd lane ln drive dr court ct place square sq highway hwy parkway pkwy terrace')})(?!\\p{L})\\.?`;
/** The addresses whose first word is not enough to know them. */
const ADDRESS_LINES = [
  // "123 Main Street, Apt 4, Austin, TX 78701" and "Oxford Street 45".
  `(?<![\\p{L}\\d.,])(?:\\d{1,5}[A-Z]? (?:(?:${NAME}|\\d{1,3}${ORDINAL}) ){1,4}${ENGLISH_STREET}(?: [NS]?[EW]?(?!\\p{L}))?|(?:${NAME} ){1,3}${ENGLISH_STREET} \\d{1,5})(?=\\s{0,3}(?:$|[,|•·;(-]))`,
  // Brasília: "SQS 308 Bloco C", "QNM 17 Conjunto A Casa 3".
  `(?<![\\p{L}\\d])(?:SH[A-Z]{1,2} )?(?:S[CHQ][A-Z]{1,3}|CL[NS]W?|Q[A-Z]{1,3}) ?\\d{1,4} ?[,-]? ?${UNIT}`,
  // "R Sete de Setembro 100 ap 5" and "R Augusta, 100 - Centro"; "R Studio 4" is a program.
  `(?<=(?:^|[|•·,;:(/-]) {0,2})R (?:d[aeo]s? )?${NAMES}(?:,? (?:n[º°o.]{0,2} ?)?\\d{1,5} ?[,-]? ?${UNIT}|, ?(?:n[º°o.]{0,2} ?)?\\d{1,5} ?- ?\\p{Lu}|,? \\d{1,5},? ${PLACE} ?[,/-] ?(?:${STATES})(?!\\p{L}))`
].map((start) => new RegExp(`${start}[^|•·;[\\]]*`, 'u'));
/** "Austin, TX", told by the postal code after it. */
const AMERICAN_CITY = new RegExp(`${PLACE}, [A-Z]{2}(?= \\d{5}(?!\\d))`, 'u');
const cityIn = (text: string) => text.match(CITY)?.[0] ?? text.match(AMERICAN_CITY)?.[0];

/** "Analista de TI - PR" has the shape of a city and is a role. */
const isRole = (text: string) =>
  normalizeSearchText(text)
    .split(/[^\p{L}]+/u)
    .some((word) => isRoleWord(word) && !/^bra[sz]il(?:ia)?$/.test(word));

/** The city goes to the profile; the street does not. */
const redactPlaces: Redact = (line, { isContact, isLabelled, owner }, { tokens }) => {
  if (!isContact && !(isLabelled && STREET_LINE.test(line))) return line;
  const hideCity = (city: string) =>
    isRole(city) ? city : tokens.offer('LOCATION', city.trim(), owner);
  const withoutLabel = line.replace(LOCATION_LABEL, (_match, label: string, value: string) => {
    const place = value.trimEnd();
    const gap = value.slice(place.length);
    const city = cityIn(place);
    if (city && city !== place)
      return label + tokens.hide('ADDRESS', '') + ` ${hideCity(city)}${gap}`;
    const street = STREET.test(place) || /\d/.test(place);
    return label + (street ? tokens.hide('ADDRESS', '') : hideCity(place)) + gap;
  });
  const hideStreet = (match: string) => {
    const city = cityIn(match);
    const kept = city ? ` ${hideCity(city)}` : '';
    return tokens.hide('ADDRESS', '') + kept + (match.length > match.trimEnd().length ? ' ' : '');
  };
  return [STREET, ...ADDRESS_LINES]
    .reduce((result, street) => result.replace(street, hideStreet), withoutLabel)
    .replace(CITY, hideCity);
};

/* ------------------------------------------------------------------ What is still left */

/** The word before "@", what is around it, and the word after. */
const LEFT_AT = /(?<![^\s|•,;()[\]])([^\s|•,;()[\]@]*)(\s{0,2}@\s{0,2})([^\s|•,;()[\]]*)/g;
const LEFT_DIGITS = /\+?\(?\d(?:(?:[ .()/_-]{0,3}|[·*~:])\d){7,}/g;
/** Dates and periods in a run of digits, which are not part of a number. */
const DATES = /(?<!\d)(?:\d{1,2}[/.-]){0,2}(?:19|20)\d{2}(?:[/.-]\d{1,2}){0,2}(?!\d)/g;
/** "12.500.000", "10 000 000": the groups of an amount, whatever comes after it. */
const GROUPED = /(?<![\d.,])\d{1,3}(?:([., ])\d{3})(?:\1\d{3})*(?!\d|[.,/-]\d)/g;
const CURRENCY = /(?:[$€£]|(?<!\p{L})(?:usd|brl|eur|gbp))\s{0,2}$/iu;
const IP_ADDRESS = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const TOKEN = /[^\s|•,;()[\]<>"]+/g;

/**
 * The last look at a line with contacts, for what no pattern knew: a word with "@", a number
 * too long to be an amount or a date, or anything made of the person's name.
 */
const sweep: Redact = (line, { isContact, isLabelled }, { tokens, names }) => {
  if (!isContact && !isLabelled) return line;
  const drop = () => tokens.hide('PERSONAL', '');
  let result = replaceFolded(line, LEFT_AT, ([, before, at, after]) => {
    // "Engineer @ Acme" is a job, and "@angular/core" away from the contacts a package.
    const isJob = /^\s+@\s+$/.test(at!) && isRoleWord(before!) && /^\p{Lu}/u.test(after!);
    const isAttached = before !== '' && /^@/.test(at!);
    return isJob || (!isContact && !isAttached) ? undefined : drop();
  });
  result = replaceFolded(result, LEFT_DIGITS, ({ index, 0: written }) => {
    const isShort = (text: string) => digitsOf(text.replace(DATES, '')).length < 8;
    if (isShort(written) || CURRENCY.test(result.slice(Math.max(0, index - 6), index))) {
      return undefined;
    }
    if (!isContact) return isAmount(written) || IP_ADDRESS.test(written) ? undefined : drop();
    // "12.345.678" alone beside the contacts is more likely a document than an amount.
    const end = index + written.length;
    // With spaces it can be a phone too, unless it counts something: "10 000 000 pessoas".
    const isCount = !/\d \d/.test(written) || /^ \p{L}/u.test(result.slice(end, end + 2));
    return isCount && !isAlone(result, index, end) && isShort(written.replace(GROUPED, ''))
      ? undefined
      : drop();
  });
  if (!isContact) return result;
  result = replaceFolded(result, TOKEN, ([word]) =>
    carriesName(word, names) ? drop() : undefined
  );
  const words = nameWordPattern(names);
  if (!words) return result;
  return replaceFolded(result, words, ({ index }, written) =>
    // Not in the middle of a placeholder.
    /\[[A-Z_]*$/.test(result.slice(Math.max(0, index - 12), index))
      ? undefined
      : tokens.hide('NAME', written, written)
  );
};

/* ---------------------------------------------------------------------------- All */

/** Joins what a line break split, and keeps the break after it so no line changes place. */
const SPLIT_BY_A_LINE = [
  /linkedin\.com\/in\/(?:[\p{L}\d%_-]{0,80}-)?\n[\p{L}\d%_-]+/giu,
  /linkedin\.com\/\nin\/[\p{L}\d%_-]+/giu,
  /github\.com\/\n[a-z\d-]+/giu,
  /\d-\n\d{4}(?!\d)/g,
  /\(\d{2}\)\n(?=9?[ .]?\d{4})/g
];

const EMAIL_IN_LINE = /([\p{L}\d._%+-]{1,64})@[\p{L}\d-]{1,63}\.\p{L}/u;
const PHONE_IN_LINE =
  /(?<![\d.,/-])\(?\d{2,3}\)?[ .-]{0,3}(?:9[ .-]?)?\d{3,4}[ .-]{0,3}\d{4}(?!\d)/;
/** Lines at the end of a CV that can repeat its contacts, without a heading. */
const FOOTER_LINES = 3;

/**
 * The lines with an email and a phone below the header, as in the footer of a page. The person's
 * name says that it is theirs; without it, it has to be at the end and not present someone else:
 * "João Souza, gerente na Acme".
 */
function footerLines(lines: readonly string[], names: readonly string[]): number[] {
  const references = lines.findIndex(isReferencesHeading);
  const last = [...lines.keys()].filter((index) => lines[index]!.trim()).slice(-FOOTER_LINES);
  return [...lines.keys()].filter((index) => {
    const line = lines[index]!;
    const user = EMAIL_IN_LINE.exec(line)?.[1];
    if (!user || !PHONE_IN_LINE.test(line)) return false;
    if (carriesName(user, names)) return true;
    const words = normalizeSearchText(line);
    if (names.some((name) => nameWords(name).every((word) => words.includes(word)))) return true;
    const people = words.replace(/\S*[@/]\S*|contat\w*|contact\w*|linkedin|github|web\w*/g, '');
    return last.includes(index) && references < 0 && !/referenc/.test(words) && !isRole(people);
  });
}

const redactNames = (text: string, patterns: readonly RegExp[], tokens: Placeholders): string =>
  patterns.reduce(
    (result, pattern) =>
      replaceFolded(result, pattern, (_match, written) => tokens.hide('NAME', written, written)),
    text
  );

/**
 * Replaces the personal data of a CV with placeholders: name, email, phone, city, street,
 * every web address, and best effort the documents and birth dates usual in Brazilian CVs.
 * Expects the text of `normalizeCvText`.
 */
export function redactCv(text: string, { knownNames = [] }: RedactCvOptions = {}): RedactedCv {
  const tokens = new Placeholders();
  // Brackets that only look like a placeholder would come back as personal data.
  let source = text.replace(PLACEHOLDER, (match) => `(${match.slice(1, -1)})`);
  for (const pattern of SPLIT_BY_A_LINE) {
    source = replaceFolded(source, pattern, (_match, written) => `${written.replace('\n', '')}\n`);
  }
  const folded = foldCharacters(source);
  const foldedLines = folded.split('\n');
  const { name, line: nameLine } = guessName(foldedLines, knownNames);
  const names = [name, ...knownNames].filter((value) => nameWords(value).length > 0);
  const patterns = namePatterns(names);
  const context: Context = { tokens, names };
  const inContacts = contactLines(foldedLines, nameLine);
  for (const index of footerLines(foldedLines, names)) inContacts[index] = true;

  // An email can start in one line and end in another, so they go first.
  const hasEmail = new Set<number>();
  const hasOwnEmail = new Set<number>();
  let withoutEmails = '';
  let end = 0;
  let line = 0;
  for (const { index, length, user, address } of findEmails(folded, names)) {
    const between = source.slice(end, index);
    line += between.split('\n').length - 1;
    const isOwn = carriesName(user, names);
    const owner: Owner = inContacts[line] ? 'contacts' : isOwn ? 'name' : 'unknown';
    const breaks = '\n'.repeat(source.slice(index, index + length).split('\n').length - 1);
    withoutEmails += between;
    withoutEmails +=
      (address ? tokens.offer('EMAIL', address, owner) : tokens.hide('PERSONAL', '')) + breaks;
    hasEmail.add(line);
    if (isOwn) hasOwnEmail.add(line);
    line += breaks.length;
    end = index + length;
  }
  const lines = (withoutEmails + source.slice(end)).split('\n');

  const infoOf = (index: number): Line => {
    const written = foldedLines[index]!;
    const isContact = inContacts[index]!;
    return {
      isContact,
      isLabelled: hasEmail.has(index) || CONTACT_LABEL.test(written) || STREET_LINE.test(written),
      network: NETWORK_LINE.exec(foldedLines[index - 1] ?? '')?.[1] ?? '',
      owner: isContact ? 'contacts' : hasOwnEmail.has(index) ? 'name' : 'unknown'
    };
  };
  const redactLine = (index: number): string => {
    const info = infoOf(index);
    const written = lines[index]!;
    if (isSectionHeading(written) || isContactHeading(written)) return written;
    let result = redactAddresses(written, info, context);
    result = redactProfiles(result, info, context);
    result = redactDocuments(result, info, context);
    result = redactPhones(result, info, context);
    // Before the places: "Maria Silva, Recife, PE" holds only one of them.
    result = redactNames(result, patterns, tokens);
    result = redactPlaces(result, info, context);
    return sweep(result, info, context);
  };
  // The contacts first, so that one of the person's is known wherever else it is.
  const redacted = [...lines];
  for (const isTurn of [true, false]) {
    for (const index of lines.keys()) {
      if (inContacts[index] === isTurn) redacted[index] = redactLine(index);
    }
  }

  return {
    // Once more, for a name that a line break split.
    text: redactNames(redacted.join('\n'), patterns, tokens),
    contacts: {
      fullName: name,
      email: tokens.offered('EMAIL'),
      phone: tokens.offered('PHONE'),
      location: tokens.offered('LOCATION'),
      linkedinUrl: tokens.offered('LINKEDIN'),
      githubUrl: tokens.offered('GITHUB'),
      portfolioUrl: tokens.offered('WEBSITE')
    },
    links: tokens.links(),
    hidden: tokens.hidden
  };
}

/** Puts back what the placeholders stood for, dropping those of discarded data. */
export function restoreCvText(value: string, { hidden }: Pick<RedactedCv, 'hidden'>): string {
  if (!value.includes('[')) return value;
  return value
    .replace(PLACEHOLDER, (token) => hidden[token] ?? '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** Separates the `[LINK_n]` placeholders of a text from the rest of it. */
export function takeCvLinks(value: string): { text: string; placeholders: string[] } {
  const placeholders = value.match(LINK_PLACEHOLDER) ?? [];
  if (!placeholders.length) return { text: value, placeholders: [] };
  const text = value
    .replace(LINK_PLACEHOLDER, ' ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/ {2,}/g, ' ')
    .replace(/[\s|•·–:-]+$/u, '')
    .trim();
  return { text, placeholders };
}
