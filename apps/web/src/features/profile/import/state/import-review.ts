import {
  findSameCertification,
  findSameEducation,
  findSameExperience,
  findSameLanguage,
  findSameProject,
  newBullets,
  newSkills,
  PROFILE_BASIC_FIELDS,
  ProfileImportInputSchema,
  type FullProfile,
  type ImportedBullet,
  type ProfileBasicField,
  type ProfileImportDraft,
  type ProfileImportInput
} from '@vitfolio/shared';
import { splitCsv } from '../../state/mappers.js';

/*
 * What the person reviews before an import is saved: every item of the draft, with the
 * choice to keep it, and the rules that say what is missing or already in the profile.
 */

export interface ReviewBullet {
  content: string;
  /** What the CV does not have, and what it has only in the part of another item. */
  unverified: string[];
  elsewhere: string[];
}

interface ReviewItem {
  /** Names the item in element IDs and in the list of errors. */
  key: string;
  included: boolean;
  /** Fields whose value is not in the part of the CV about the item. */
  unverified: string[];
}

export interface ReviewExperience extends ReviewItem {
  company: string;
  role: string;
  location: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  bullets: ReviewBullet[];
}

export interface ReviewProject extends ReviewItem {
  name: string;
  roleOrContext: string;
  url: string;
  repoUrl: string;
  techStackText: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  bullets: ReviewBullet[];
}

export interface ReviewEducation extends ReviewItem {
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startDate: string;
  endDate: string;
}

export interface ReviewSkillCategory extends ReviewItem {
  name: string;
  skills: string[];
  /** A skill typed and not added yet. */
  skillDraft: string;
}

export interface ReviewCertification extends ReviewItem {
  name: string;
  issuer: string;
  issueDate: string;
  url: string;
}

export interface ReviewLanguage extends ReviewItem {
  name: string;
  proficiency: string;
}

export interface ReviewBasic {
  key: string;
  field: ProfileBasicField;
  value: string;
  /** What the profile has now; the CV only replaces it when `included`. */
  current: string;
  included: boolean;
  unverified: boolean;
}

export interface ImportReview {
  basics: ReviewBasic[];
  experiences: ReviewExperience[];
  projects: ReviewProject[];
  skillCategories: ReviewSkillCategory[];
  educations: ReviewEducation[];
  certifications: ReviewCertification[];
  languages: ReviewLanguage[];
  /** Skills of the CV that the profile already has, left out of the review. */
  knownSkills: string[];
  unusedLinks: string[];
  leftOut: string[];
}

export const REVIEW_SECTIONS = [
  'experiences',
  'projects',
  'skillCategories',
  'educations',
  'certifications',
  'languages'
] as const;
export type ReviewSection = (typeof REVIEW_SECTIONS)[number];

/** Messages by `key.field`, or `key.bullets.0` for a bullet. */
export type ReviewErrors = Record<string, string>;

/** Whether the profile already has the item, by the rule the API saves with. */
export function isInProfile(
  section: ReviewSection,
  item: ImportReview[ReviewSection][number],
  profile: FullProfile
): boolean {
  switch (section) {
    case 'experiences':
      return Boolean(findSameExperience(item as ReviewExperience, profile.experiences));
    case 'projects':
      return Boolean(findSameProject(item as ReviewProject, profile.projects));
    case 'educations':
      return Boolean(findSameEducation(item as ReviewEducation, profile.educations));
    case 'certifications':
      return Boolean(findSameCertification(item as ReviewCertification, profile.certifications));
    case 'languages':
      return Boolean(findSameLanguage(item as ReviewLanguage, profile.languages));
    case 'skillCategories':
      // Known skills are already out; the new ones join the category of the same name.
      return false;
  }
}

/** Whether an item the profile has can still add something to it: the bullets it lacks. */
export const addsToExisting = (section: ReviewSection): boolean =>
  section === 'experiences' || section === 'projects';

const copyBullets = (bullets: ImportedBullet[]): ReviewBullet[] =>
  bullets.map(({ content, unverified, elsewhere }) => ({
    content,
    unverified: [...unverified],
    elsewhere: [...elsewhere]
  }));

export function buildReview(draft: ProfileImportDraft, profile: FullProfile): ImportReview {
  /** Adds what every item has; what the profile already has starts left out. */
  const review = <S extends ReviewSection, T extends object>(section: S, items: T[]) =>
    items.map((item, index) => {
      const reviewed = {
        unverified: [] as string[],
        ...item,
        key: `${section}-${index}`,
        included: true
      };
      reviewed.included = !isInProfile(
        section,
        reviewed as unknown as ImportReview[ReviewSection][number],
        profile
      );
      return reviewed;
    });

  const categories = draft.skillCategories.map(({ name, skills }) => ({
    name,
    skills: newSkills(skills, profile.skillCategories),
    skillDraft: ''
  }));
  const kept = new Set(categories.flatMap(({ skills }) => skills));

  return {
    basics: PROFILE_BASIC_FIELDS.map((field) => ({
      key: `basics-${field}`,
      field,
      value: draft.basics[field],
      current: profile.basics[field],
      included: !profile.basics[field],
      unverified: draft.basics.unverified.includes(field)
    })).filter(
      ({ field, value, current }) =>
        // The name is the one thing every résumé needs, so its absence is worth showing.
        (value && value !== current) || (field === 'fullName' && !current)
    ),
    experiences: review(
      'experiences',
      draft.experiences.map((item) => ({ ...item, bullets: copyBullets(item.bullets) }))
    ),
    projects: review(
      'projects',
      draft.projects.map(({ techStack, ...item }) => ({
        ...item,
        techStackText: techStack.join(', '),
        unverified: item.unverified.map((name) => (name === 'techStack' ? 'techStackText' : name)),
        bullets: copyBullets(item.bullets)
      }))
    ),
    skillCategories: review(
      'skillCategories',
      categories.filter(({ skills }) => skills.length)
    ),
    educations: review('educations', draft.educations),
    certifications: review('certifications', draft.certifications),
    languages: review('languages', draft.languages),
    knownSkills: draft.skillCategories.flatMap(({ skills }) => skills).filter((s) => !kept.has(s)),
    unusedLinks: draft.unusedLinks,
    leftOut: draft.leftOut
  };
}

/** The items that will really be saved: kept, and with something the profile lacks. */
export function itemsToSave<S extends ReviewSection>(
  section: S,
  review: ImportReview,
  profile: FullProfile
): ImportReview[S] {
  const items = review[section] as ImportReview[ReviewSection][number][];
  return items.filter(
    (item) => item.included && (addsToExisting(section) || !isInProfile(section, item, profile))
  ) as ImportReview[S];
}

/** How many bullets an item the profile already has would add to it. */
export function countNewBullets(
  section: ReviewSection,
  item: ReviewExperience | ReviewProject,
  profile: FullProfile
): number {
  const same =
    section === 'experiences'
      ? findSameExperience(item as ReviewExperience, profile.experiences)
      : findSameProject(item as ReviewProject, profile.projects);
  return newBullets(
    item.bullets.map(({ content }) => content),
    same?.bullets ?? []
  ).length;
}

const filledBullets = (bullets: ReviewBullet[]): string[] =>
  bullets.map(({ content }) => content.trim()).filter(Boolean);

export function buildImportInput(review: ImportReview, profile: FullProfile): ProfileImportInput {
  const basics = review.basics.filter(({ included, value }) => included && value.trim());
  return {
    basics: Object.fromEntries(basics.map(({ field, value }) => [field, value.trim()])),
    replaceBasics: basics.filter(({ current }) => current).map(({ field }) => field),
    experiences: itemsToSave('experiences', review, profile).map((item) => ({
      company: item.company,
      role: item.role,
      location: item.location,
      startDate: item.startDate,
      endDate: item.isCurrent ? '' : item.endDate,
      isCurrent: item.isCurrent,
      bullets: filledBullets(item.bullets)
    })),
    projects: itemsToSave('projects', review, profile).map((item) => ({
      name: item.name,
      roleOrContext: item.roleOrContext,
      url: item.url,
      repoUrl: item.repoUrl,
      techStack: splitCsv(item.techStackText),
      startDate: item.startDate,
      endDate: item.isCurrent ? '' : item.endDate,
      isCurrent: item.isCurrent,
      bullets: filledBullets(item.bullets)
    })),
    skillCategories: itemsToSave('skillCategories', review, profile).map((item) => ({
      name: item.name,
      skills: [...item.skills, ...splitCsv(item.skillDraft)]
    })),
    educations: itemsToSave('educations', review, profile).map((item) => ({
      institution: item.institution,
      degree: item.degree,
      fieldOfStudy: item.fieldOfStudy,
      startDate: item.startDate,
      endDate: item.endDate
    })),
    certifications: itemsToSave('certifications', review, profile).map((item) => ({
      name: item.name,
      issuer: item.issuer,
      issueDate: item.issueDate,
      url: item.url
    })),
    languages: itemsToSave('languages', review, profile).map((item) => ({
      name: item.name,
      proficiency: item.proficiency
    }))
  };
}

const REQUIRED_MESSAGES: Record<string, string> = {
  'experiences.company': 'Informe a empresa.',
  'experiences.role': 'Informe o cargo.',
  'experiences.startDate': 'Informe quando começou, por exemplo “Mar 2021” ou “2021”.',
  'projects.name': 'Informe o nome do projeto.',
  'skillCategories.name': 'Dê um nome para o grupo.',
  'skillCategories.skills': 'Adicione uma habilidade ou deixe o grupo de fora.',
  'educations.institution': 'Informe a instituição.',
  'educations.degree': 'Escolha o tipo de formação.',
  'certifications.name': 'Informe o nome da certificação.',
  'languages.name': 'Informe o idioma.',
  'languages.proficiency': 'Informe o nível, por exemplo “Intermediário”.'
};

/** What stops the import from being saved, checked by the same schema the API uses. */
export function findReviewErrors(review: ImportReview, profile: FullProfile): ReviewErrors {
  const result = ProfileImportInputSchema.safeParse(buildImportInput(review, profile));
  const errors: ReviewErrors = {};
  if (result.success) return errors;
  for (const issue of result.error.issues) {
    const [section, index, field = '', position] = issue.path;
    const key =
      section === 'basics'
        ? `basics-${index}.value`
        : issueKey(review, profile, section as ReviewSection, index as number, field, position);
    errors[key] ??=
      issue.code === 'too_big'
        ? field === 'techStack' || (field === 'skills' && position !== undefined)
          ? `Cada item pode ter até ${issue.maximum} caracteres.`
          : `Use até ${issue.maximum} caracteres.`
        : (REQUIRED_MESSAGES[`${section}.${field}`] ?? 'Confira este campo.');
  }
  return errors;
}

function issueKey(
  review: ImportReview,
  profile: FullProfile,
  section: ReviewSection,
  index: number,
  field: string | number,
  position: string | number | undefined
): string {
  const item = itemsToSave(section, review, profile)[index]!;
  if (field === 'bullets' && 'bullets' in item) {
    // Empty bullets are not sent, so the position counts only the others.
    const filled = item.bullets.filter(({ content }) => content.trim());
    return `${item.key}.bullets.${item.bullets.indexOf(filled[position as number]!)}`;
  }
  return `${item.key}.${field === 'techStack' ? 'techStackText' : field}`;
}

export function countToSave(review: ImportReview, profile: FullProfile): number {
  const basics = review.basics.filter(({ included, value }) => included && value.trim()).length;
  return REVIEW_SECTIONS.reduce(
    (total, section) => total + itemsToSave(section, review, profile).length,
    basics
  );
}
