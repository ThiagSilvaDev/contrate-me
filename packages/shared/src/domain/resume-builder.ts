import type { FullProfile } from '../schemas/profile.js';
import type { TailoredResumeData, TailoringPlan } from '../schemas/application.js';
import { planHeadline } from './headline.js';
import { resolveProposalText, resolveSkillSelection } from './proposal.js';
import { applyResumeEdits } from './resume-edits.js';

type Profile = FullProfile;

/*
 * Field-by-field mapping from stored records to resume data. Both builders below
 * go through these so a field added to the resume is declared in exactly one place.
 * The review may supply explicit edits to profile fields for this application.
 */

function toResumeProfile(
  profile: Profile['basics'],
  summary: string,
  headline = profile.headline
): TailoredResumeData['basics'] {
  return {
    fullName: profile.fullName,
    headline,
    email: profile.email,
    phone: profile.phone,
    location: profile.location,
    linkedinUrl: profile.linkedinUrl,
    githubUrl: profile.githubUrl,
    portfolioUrl: profile.portfolioUrl,
    summary
  };
}

function toResumeExperience(
  exp: Profile['experiences'][number],
  bullets: string[]
): TailoredResumeData['experiences'][number] {
  return {
    id: exp.id,
    company: exp.company,
    role: exp.role,
    subtitle: exp.subtitle,
    location: exp.location,
    startDate: exp.startDate,
    endDate: exp.endDate,
    isCurrent: exp.isCurrent,
    bullets
  };
}

function toResumeProject(
  proj: Profile['projects'][number],
  bullets: string[]
): TailoredResumeData['projects'][number] {
  return {
    id: proj.id,
    name: proj.name,
    roleOrContext: proj.roleOrContext,
    url: proj.url,
    repoUrl: proj.repoUrl,
    techStack: proj.techStack,
    startDate: proj.startDate,
    endDate: proj.endDate,
    isCurrent: proj.isCurrent,
    bullets
  };
}

function toResumeEducation(
  edu: Profile['educations'][number]
): TailoredResumeData['educations'][number] {
  return {
    id: edu.id,
    institution: edu.institution,
    degree: edu.degree,
    fieldOfStudy: edu.fieldOfStudy,
    startDate: edu.startDate,
    endDate: edu.endDate
  };
}

function toResumeCertification(
  cert: Profile['certifications'][number]
): TailoredResumeData['certifications'][number] {
  return {
    id: cert.id,
    name: cert.name,
    issuer: cert.issuer,
    issueDate: cert.issueDate,
    url: cert.url
  };
}

function toResumeLanguage(
  lang: Profile['languages'][number]
): TailoredResumeData['languages'][number] {
  return { id: lang.id, name: lang.name, proficiency: lang.proficiency };
}

const bulletTexts = (bullets: { content: string }[]) => bullets.map((b) => b.content);

/** Bullets the plan keeps, resolved to the text the user finally chose. */
function approvedBulletTexts(bullets: TailoringPlan['experiences'][number]['bullets']): string[] {
  return bullets
    .filter((b) => b.included)
    .map((b) => resolveProposalText(b))
    .filter(Boolean);
}

/** The whole profile, untouched (used for template and pre-tailoring previews). */
export function buildResumeDataFromProfile(fullProfile: FullProfile): TailoredResumeData {
  return {
    basics: toResumeProfile(fullProfile.basics, fullProfile.basics.summary),
    experiences: fullProfile.experiences.map((exp) =>
      toResumeExperience(exp, bulletTexts(exp.bullets))
    ),
    projects: fullProfile.projects.map((proj) => toResumeProject(proj, bulletTexts(proj.bullets))),
    educations: fullProfile.educations.map(toResumeEducation),
    skillCategories: fullProfile.skillCategories
      .filter((cat) => cat.skills.length > 0)
      .map(({ id, name, skills }) => ({ id, name, skills })),
    certifications: fullProfile.certifications.map(toResumeCertification),
    languages: fullProfile.languages.map(toResumeLanguage)
  };
}

/** Only what the approved plan keeps, with the user's final wording. */
export function buildResumeDataFromPlan(
  fullProfile: FullProfile,
  plan: TailoringPlan
): TailoredResumeData {
  const reviewedProfile = applyResumeEdits(fullProfile, plan.resumeEdits);
  const expById = new Map(reviewedProfile.experiences.map((e) => [e.id, e]));
  const projById = new Map(reviewedProfile.projects.map((p) => [p.id, p]));
  const skillsByCategoryId = new Map(reviewedProfile.skillCategories.map((c) => [c.id, c.skills]));
  const educationIds = new Set(plan.selectedEducationIds);
  const certificationIds = new Set(plan.selectedCertificationIds);
  const languageIds = new Set(plan.selectedLanguageIds);

  return {
    basics: toResumeProfile(
      reviewedProfile.basics,
      plan.summary.included ? resolveProposalText(plan.summary) : '',
      // The headline item replaces the legacy headline edit (see `planHeadline`).
      resolveProposalText(planHeadline(plan, fullProfile.basics))
    ),
    // Plan entries whose record no longer exists in the profile are ignored.
    experiences: plan.experiences.flatMap((entry) => {
      const exp = expById.get(entry.id);
      return entry.included && exp
        ? [toResumeExperience(exp, approvedBulletTexts(entry.bullets))]
        : [];
    }),
    projects: plan.projects.flatMap((entry) => {
      const proj = projById.get(entry.id);
      return entry.included && proj
        ? [toResumeProject(proj, approvedBulletTexts(entry.bullets))]
        : [];
    }),
    educations: reviewedProfile.educations
      .filter((edu) => educationIds.has(edu.id))
      .map(toResumeEducation),
    skillCategories: plan.skillCategories
      .filter((category) => category.included)
      .map((category) => ({
        id: category.id,
        name: category.name,
        skills: resolveSkillSelection(category, skillsByCategoryId.get(category.id))
          .map((skill) => skill.trim())
          .filter(Boolean)
      }))
      .filter((category) => category.skills.length > 0),
    certifications: reviewedProfile.certifications
      .filter((cert) => certificationIds.has(cert.id))
      .map(toResumeCertification),
    languages: reviewedProfile.languages
      .filter((lang) => languageIds.has(lang.id))
      .map(toResumeLanguage)
  };
}
