import type {
  CertificationInput,
  EducationInput,
  ExperienceInput,
  LanguageInput,
  ProjectInput
} from '../schemas/profile.js';
import { normalizeSearchText } from './formatting.js';
import { isSameMonth, parseResumeMonth } from './resume-date.js';
import { equivalentTerms } from './term-aliases.js';

/*
 * When an imported item is one the Master Profile already has. The review uses these rules to
 * leave repeated items out, and the API to save the same import twice without repeating it.
 * They compare names without case, accents or punctuation, and an empty field fits any other.
 */

const key = (value: string): string =>
  normalizeSearchText(value)
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();

const fits = (a: string, b: string): boolean => !key(a) || !key(b) || key(a) === key(b);
const same = (a: string, b: string): boolean => key(a) !== '' && key(a) === key(b);

/** The same start, as far as both say: the year, and the month when each one has it. */
function sameStart(a: string, b: string): boolean {
  const [first, second] = [parseResumeMonth(a), parseResumeMonth(b)];
  return first && second ? isSameMonth(first, second) : fits(a, b);
}

type ExperienceIdentity = Pick<ExperienceInput, 'company' | 'role' | 'startDate'>;

/**
 * The same job: one company and role, started in the same month, or in the same year when one
 * of them gives no month. Coming back to a company later, or a new title in it, is another job.
 */
export function findSameExperience<T extends ExperienceIdentity>(
  item: ExperienceIdentity,
  existing: readonly T[]
): T | undefined {
  return existing.find(
    (other) =>
      same(item.company, other.company) &&
      same(item.role, other.role) &&
      sameStart(item.startDate, other.startDate)
  );
}

export function findSameProject<T extends Pick<ProjectInput, 'name'>>(
  item: Pick<ProjectInput, 'name'>,
  existing: readonly T[]
): T | undefined {
  return existing.find((other) => same(item.name, other.name));
}

type EducationIdentity = Pick<EducationInput, 'institution' | 'degree' | 'fieldOfStudy'>;

export function findSameEducation<T extends EducationIdentity>(
  item: EducationIdentity,
  existing: readonly T[]
): T | undefined {
  return existing.find(
    (other) =>
      same(item.institution, other.institution) &&
      fits(item.degree, other.degree) &&
      fits(item.fieldOfStudy, other.fieldOfStudy)
  );
}

type CertificationIdentity = Pick<CertificationInput, 'name' | 'issuer'>;

export function findSameCertification<T extends CertificationIdentity>(
  item: CertificationIdentity,
  existing: readonly T[]
): T | undefined {
  return existing.find((other) => same(item.name, other.name) && fits(item.issuer, other.issuer));
}

export function findSameLanguage<T extends Pick<LanguageInput, 'name'>>(
  item: Pick<LanguageInput, 'name'>,
  existing: readonly T[]
): T | undefined {
  return existing.find((other) => same(item.name, other.name));
}

export function findSameSkillCategory<T extends { name: string }>(
  item: { name: string },
  existing: readonly T[]
): T | undefined {
  return existing.find((other) => same(item.name, other.name));
}

/** The skills no category has yet, in any spelling (`JS` is `JavaScript`), each one once. */
export function newSkills(
  skills: readonly string[],
  existing: readonly { skills: readonly string[] }[]
): string[] {
  const known = new Set(existing.flatMap((category) => category.skills.flatMap(equivalentTerms)));
  return skills.filter((skill) => {
    const spellings = equivalentTerms(skill);
    if (!spellings.length || spellings.some((spelling) => known.has(spelling))) return false;
    spellings.forEach((spelling) => known.add(spelling));
    return true;
  });
}

/** The bullets a record does not have yet, each one once. */
export function newBullets(
  bullets: readonly string[],
  existing: readonly { content: string }[]
): string[] {
  const known = new Set(existing.map(({ content }) => key(content)));
  return bullets.filter((bullet) => {
    const text = key(bullet);
    if (!text || known.has(text)) return false;
    known.add(text);
    return true;
  });
}
