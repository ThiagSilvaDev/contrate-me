import {
  buildResumeDataFromProfile,
  findSameExperience,
  findSameProject,
  findSameSkillCategory,
  newBullets,
  type FullProfile,
  type TailoredResumeData
} from '@vitfolio/shared';
import { splitCsv } from '../../state/mappers.js';
import {
  itemsToSave,
  type ImportReview,
  type ReviewExperience,
  type ReviewProject
} from './import-review.js';

const bulletsOf = (item: ReviewExperience | ReviewProject): string[] =>
  item.bullets.map(({ content }) => content.trim()).filter(Boolean);

/**
 * The page as it would be if the review was saved now: what the profile has, with what was kept
 * in the review added by the rules the API saves with. A record of the review has its key as ID,
 * also when it only adds bullets to one the profile already has.
 */
export function buildReviewPage(review: ImportReview, profile: FullProfile): TailoredResumeData {
  const page = buildResumeDataFromProfile(profile);

  for (const { field, value, included } of review.basics) {
    if (included && value.trim()) page.basics[field] = value.trim();
  }

  for (const item of itemsToSave('experiences', review, profile)) {
    const same = findSameExperience(item, profile.experiences);
    const shown = same && page.experiences.find(({ id }) => id === same.id);
    if (shown) {
      shown.id = item.key;
      shown.bullets = [...shown.bullets, ...newBullets(bulletsOf(item), same.bullets)];
      continue;
    }
    page.experiences.push({
      id: item.key,
      company: item.company,
      role: item.role,
      location: item.location,
      startDate: item.startDate,
      endDate: item.isCurrent ? '' : item.endDate,
      isCurrent: item.isCurrent,
      bullets: bulletsOf(item)
    });
  }

  for (const item of itemsToSave('projects', review, profile)) {
    const same = findSameProject(item, profile.projects);
    const shown = same && page.projects.find(({ id }) => id === same.id);
    if (shown) {
      shown.id = item.key;
      shown.bullets = [...shown.bullets, ...newBullets(bulletsOf(item), same.bullets)];
      continue;
    }
    page.projects.push({
      id: item.key,
      name: item.name,
      roleOrContext: item.roleOrContext,
      url: item.url,
      repoUrl: item.repoUrl,
      techStack: splitCsv(item.techStackText),
      startDate: item.startDate,
      endDate: item.isCurrent ? '' : item.endDate,
      isCurrent: item.isCurrent,
      bullets: bulletsOf(item)
    });
  }

  for (const item of itemsToSave('skillCategories', review, profile)) {
    const skills = [...item.skills, ...splitCsv(item.skillDraft)];
    if (!skills.length) continue;
    const shown = findSameSkillCategory(item, page.skillCategories);
    if (shown) shown.skills = [...shown.skills, ...skills];
    else page.skillCategories.push({ id: item.key, name: item.name, skills });
  }

  page.educations.push(
    ...itemsToSave('educations', review, profile).map(
      ({ key, institution, degree, fieldOfStudy, startDate, endDate }) => ({
        id: key,
        institution,
        degree,
        fieldOfStudy,
        startDate,
        endDate
      })
    )
  );
  page.certifications.push(
    ...itemsToSave('certifications', review, profile).map(
      ({ key, name, issuer, issueDate, url }) => ({ id: key, name, issuer, issueDate, url })
    )
  );
  page.languages.push(
    ...itemsToSave('languages', review, profile).map(({ key, name, proficiency }) => ({
      id: key,
      name,
      proficiency
    }))
  );
  return page;
}
