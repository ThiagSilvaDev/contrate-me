import { z } from 'zod';
import {
  EDUCATION_DEGREE_OPTIONS,
  MAX_BULLET_CONTENT_LENGTH,
  MAX_PROFILE_HEADLINE_LENGTH,
  MAX_PROFILE_SUMMARY_LENGTH,
  MAX_SKILL_LENGTH,
  newBullets,
  newSkills,
  normalizeSearchText,
  parseResumeMonth,
  takeCvLinks,
  type ImportedBullet,
  type ImportedCertification,
  type ImportedEducation,
  type ImportedExperience,
  type ImportedLanguage,
  type ImportedProject,
  type ImportedSkillCategory
} from '@vitfolio/shared';
import { CvItems, CvText, fold, isOngoing, type CvItem, type ItemKind } from './cv-source.js';

/*
 * The `importProfile` step: what the model may answer, and the check that every name,
 * figure and word of the answer is in the CV it read, in the part about its item. The step
 * extracts; anything else in the answer is dropped, or marked for the person to check.
 */

const text = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((value) => String(value ?? '').trim());
const flag = z
  .boolean()
  .nullish()
  .transform((value) => value ?? false);
const list = <T extends z.ZodTypeAny>(item: T) =>
  z
    .array(item)
    .nullish()
    .transform((items): z.output<T>[] => items ?? []);

/** Lenient on purpose: a missing field is normal in a CV, and the person fills it in later. */
export const importedProfileSchema = z.object({
  headline: text,
  summary: text,
  experiences: list(
    z.object({
      company: text,
      role: text,
      location: text,
      startDate: text,
      endDate: text,
      isCurrent: flag,
      bullets: list(text)
    })
  ),
  projects: list(
    z.object({
      name: text,
      roleOrContext: text,
      techStack: list(text),
      startDate: text,
      endDate: text,
      isCurrent: flag,
      links: list(text),
      bullets: list(text)
    })
  ),
  educations: list(
    z.object({
      institution: text,
      degree: text,
      fieldOfStudy: text,
      startDate: text,
      endDate: text
    })
  ),
  skillCategories: list(z.object({ name: text, skills: list(text) })),
  certifications: list(z.object({ name: text, issuer: text, issueDate: text, links: list(text) })),
  languages: list(z.object({ name: text, proficiency: text }))
});
export type RawImportedProfile = z.infer<typeof importedProfileSchema>;

/** Placeholders of web addresses (`[LINK_1]`), or an address left in the text. */
interface WithLinks {
  links: string[];
}

/** The checked answer. Private data is still behind its placeholders. */
export interface ImportedProfile {
  headline: string;
  summary: string;
  /** Of the two fields above, those with something the CV does not have. */
  unverified: string[];
  experiences: ImportedExperience[];
  /** `links` can be marked too, like any field. */
  projects: (Omit<ImportedProject, 'url' | 'repoUrl'> & WithLinks)[];
  skillCategories: ImportedSkillCategory[];
  educations: ImportedEducation[];
  certifications: (Omit<ImportedCertification, 'url'> & WithLinks)[];
  languages: ImportedLanguage[];
  leftOut: string[];
}

const clip = (value: string, max: number): string => value.slice(0, max).trim();

/** What an item was checked against: its own part of the CV, and then all of it. */
interface Sources {
  part: CvText;
  whole: CvText;
}

/**
 * A date as the CV writes it, or at least its year; never one worked out by the model. It is
 * `sure` only when the part of the item has it whole.
 */
function checkedDate(value: string, { part, whole }: Sources): { date: string; sure: boolean } {
  if (!fold(value)) return { date: '', sure: true };
  const date = clip(value, 40);
  if (part.hasDate(value)) return { date, sure: true };
  if (whole.hasDate(value)) return { date, sure: false };
  const year = parseResumeMonth(value)?.year.toString() ?? '';
  return { date: year && whole.hasDate(year) ? year : '', sure: false };
}

/** The dates of an item; still going on only when the CV says so. */
function period(
  { startDate, endDate, isCurrent }: { startDate: string; endDate: string; isCurrent: boolean },
  sources: Sources
) {
  const claimsOngoing = isCurrent || isOngoing(endDate);
  const ongoing = claimsOngoing && sources.whole.saysOngoing;
  const start = checkedDate(startDate, sources);
  const end = claimsOngoing ? { date: '', sure: ongoing } : checkedDate(endDate, sources);
  const isOpen = !endDate && !claimsOngoing && sources.part.saysOngoing;
  return {
    dates: { startDate: start.date, endDate: end.date, isCurrent: ongoing },
    unverified: [
      ...(start.sure ? [] : ['startDate']),
      ...(end.sure ? [] : ['endDate']),
      ...((ongoing && !sources.part.saysOngoing) || isOpen ? ['isCurrent'] : [])
    ]
  };
}

/** Splits a paragraph that does not fit one bullet, between sentences when it can. */
function splitBullet(content: string): string[] {
  const parts: string[] = [];
  let rest = content;
  while (rest.length > MAX_BULLET_CONTENT_LENGTH) {
    const head = rest.slice(0, MAX_BULLET_CONTENT_LENGTH);
    const sentence = Math.max(...['. ', '; ', '! ', '? '].map((end) => head.lastIndexOf(end)));
    const space = head.lastIndexOf(' ');
    const cut = sentence > 0 ? sentence + 1 : space > 0 ? space : MAX_BULLET_CONTENT_LENGTH;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return [...parts, rest];
}

const BULLET_MARK = /^(?:[•*·–—-]\s+|•)/u;
const LINK_LABEL_ONLY =
  /^(?:(?:links?|site|website|demo|repo(?:sit[oó]rio|sitory)?|github|url|c[oó]digo|code|acesse|dispon[ií]vel|em|projeto|do|at|available|live)\W*)*$/i;

function checkedBullets(bullets: readonly string[], { part, whole }: Sources): ImportedBullet[] {
  const contents = bullets
    .flatMap((bullet) => splitBullet(bullet.replace(BULLET_MARK, '').trim()))
    .filter(Boolean);
  return newBullets(contents, []).map((content) => {
    const unverified = whole.missing(content);
    const elsewhere = part.missing(content).filter((value) => !unverified.includes(value));
    return { content, unverified, elsewhere };
  });
}

/** Names of the fields whose value is not in the part of the item. */
function notIn<T extends Record<string, string>>(part: CvText, fields: T): string[] {
  return Object.entries(fields)
    .filter(([, value]) => !part.has(value))
    .map(([name]) => name);
}

const withoutLinks = (value: string, max = 160): string => clip(takeCvLinks(value).text, max);

function degreeName(degree: string): string {
  const wanted = normalizeSearchText(degree);
  const known = EDUCATION_DEGREE_OPTIONS.find(({ value }) => normalizeSearchText(value) === wanted);
  return known?.value ?? degree;
}

/**
 * Checks the model's answer against the text it read. An item whose name is not in the CV, a
 * skill the CV does not mention and an invented date are dropped. Everything else is kept, and
 * marked in `unverified` when the part of the CV about the item does not have it.
 */
export function groundImportedProfile(raw: RawImportedProfile, cvText: string): ImportedProfile {
  const whole = new CvText(cvText);
  const leftOut: string[] = [];
  /** Keeps the items of which the CV has at least one of the names that identify them. */
  const inCv = <T>(kind: ItemKind, items: readonly T[], namesOf: (item: T) => string[]) =>
    items.flatMap((item) => {
      const given = namesOf(item).filter(Boolean);
      if (!given.length || given.some((name) => whole.has(name))) {
        return [{ item, place: { kind, names: namesOf(item).map((name) => withoutLinks(name)) } }];
      }
      leftOut.push(given.join(' · '));
      return [];
    });
  const terms = (values: readonly string[], maxLength: number): string[] =>
    values.filter((value) => {
      if (!value) return false;
      const valid = value.length <= maxLength && whole.hasTerm(value);
      if (!valid) leftOut.push(value);
      return valid;
    });
  const linksOf = (links: readonly string[], ...texts: string[]): string[] => [
    ...new Set(
      [...links, ...texts.flatMap((value) => takeCvLinks(value).placeholders)].filter((link) =>
        whole.hasLink(link)
      )
    )
  ];

  const experienceItems = inCv('experience', raw.experiences, ({ company, role }) => [
    company,
    role
  ]);
  const projectItems = inCv('project', raw.projects, ({ name }) => [name]);
  const educationItems = inCv(
    'education',
    raw.educations,
    ({ institution, degree, fieldOfStudy }) => [institution, degree, fieldOfStudy]
  );
  const certificationItems = inCv(
    'certification',
    raw.certifications.filter(({ name }) => name),
    ({ name }) => [name]
  );
  const languageItems = inCv(
    'language',
    raw.languages.filter(({ name }) => name),
    ({ name }) => [name]
  );
  const cvItems = new CvItems(
    whole,
    cvText,
    [experienceItems, projectItems, educationItems, certificationItems, languageItems].flatMap(
      (items): CvItem[] => items.map(({ place }) => place)
    )
  );
  const partOf = (place: CvItem) => {
    const { text: part, isSplit } = cvItems.partOf(place);
    return { part, isSplit, sources: { part, whole } };
  };

  const experiences = experienceItems
    .map(({ item, place }): ImportedExperience => {
      const { part, isSplit, sources } = partOf(place);
      const names = {
        company: withoutLinks(item.company),
        role: withoutLinks(item.role),
        location: withoutLinks(item.location)
      };
      const { dates, unverified } = period(item, sources);
      return {
        ...names,
        ...dates,
        bullets: checkedBullets(item.bullets, sources),
        unverified: marked(notIn(part, names), isSplit && 'role', unverified)
      };
    })
    .filter(({ company, role, bullets }) => company || role || bullets.length);

  const projects = projectItems
    .map(({ item, place }) => {
      const { part, sources } = partOf(place);
      const names = {
        name: withoutLinks(item.name),
        roleOrContext: withoutLinks(item.roleOrContext)
      };
      // "Repositório: [LINK_1]" is an address of the project, not something that was done.
      const [linkOnly, bullets] = [true, false].map((wanted) =>
        item.bullets.filter((bullet) => {
          const { text: rest, placeholders } = takeCvLinks(bullet);
          return (placeholders.length > 0 && LINK_LABEL_ONLY.test(rest)) === wanted;
        })
      ) as [string[], string[]];
      const techStack = newSkills(terms(item.techStack, 60), []);
      const links = linksOf(item.links, item.name, item.roleOrContext, ...linkOnly);
      const { dates, unverified } = period(item, sources);
      return {
        ...names,
        techStack,
        ...dates,
        bullets: checkedBullets(bullets, sources),
        links,
        unverified: marked(
          notIn(part, names),
          !techStack.every((term) => part.hasTerm(term)) && 'techStack',
          unverified,
          !links.every((link) => part.hasLink(link)) && 'links'
        )
      };
    })
    .filter(({ name, bullets }) => name || bullets.length);

  const educations = educationItems
    .map(({ item, place }): ImportedEducation => {
      const { part, isSplit, sources } = partOf(place);
      const names = {
        institution: withoutLinks(item.institution, 180),
        degree: clip(item.degree, 180),
        fieldOfStudy: clip(item.fieldOfStudy, 180)
      };
      const start = checkedDate(item.startDate, sources);
      const end = isOngoing(item.endDate)
        ? { date: '', sure: part.saysOngoing }
        : checkedDate(item.endDate, sources);
      return {
        ...names,
        degree: degreeName(names.degree),
        startDate: start.date,
        endDate: end.date,
        unverified: marked(
          notIn(part, names),
          isSplit && 'institution',
          !start.sure && 'startDate',
          !end.sure && 'endDate'
        )
      };
    })
    .filter(({ institution, degree, fieldOfStudy }) => institution || degree || fieldOfStudy);

  const certifications = certificationItems.map(({ item, place }) => {
    const { part, sources } = partOf(place);
    const names = { name: withoutLinks(item.name, 180), issuer: withoutLinks(item.issuer) };
    const { date: issueDate, sure } = checkedDate(item.issueDate, sources);
    const links = linksOf(item.links, item.name, item.issuer);
    return {
      ...names,
      issueDate,
      links,
      unverified: marked(
        notIn(part, names),
        !sure && 'issueDate',
        !links.every((link) => part.hasLink(link)) && 'links'
      )
    };
  });

  const languages = languageItems.map(({ item, place }): ImportedLanguage => {
    const names = { name: clip(item.name, 80), proficiency: clip(item.proficiency, 80) };
    return { ...names, unverified: notIn(partOf(place).part, names) };
  });

  // A line the CV does not have cannot be its headline.
  const headline = withoutLinks(raw.headline, MAX_PROFILE_HEADLINE_LENGTH);
  const summary = clip(raw.summary, MAX_PROFILE_SUMMARY_LENGTH);
  return {
    headline: whole.missing(headline).length ? '' : headline,
    summary,
    unverified: whole.missing(summary).length ? ['summary'] : [],
    experiences,
    projects,
    skillCategories: skillCategories(raw.skillCategories, whole, terms),
    educations,
    certifications,
    languages,
    leftOut: [...new Set(leftOut)]
  };
}

/** The names of the marked fields, each one once. */
const marked = (...fields: (string | false | string[])[]): string[] => [
  ...new Set(fields.flat().filter((field): field is string => Boolean(field)))
];

/** Skills under the headings of the CV; those without one share a single category. */
function skillCategories(
  raw: RawImportedProfile['skillCategories'],
  source: CvText,
  terms: (values: readonly string[], maxLength: number) => string[]
): ImportedSkillCategory[] {
  const general = source.has('skills') && !source.has('habilidades') ? 'Skills' : 'Habilidades';
  const categories: ImportedSkillCategory[] = [];
  for (const { name, skills } of raw) {
    const title = name && source.has(name) ? clip(name, 100) : general;
    const added = newSkills(terms(skills, MAX_SKILL_LENGTH), categories);
    if (!added.length) continue;
    const existing = categories.find((category) => category.name === title);
    if (existing) existing.skills.push(...added);
    else categories.push({ name: title, skills: added });
  }
  return categories;
}
