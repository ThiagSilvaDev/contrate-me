import type { ResumeEdits } from '../schemas/application.js';
import type { FullProfile } from '../schemas/profile.js';

export function applyResumeEdits(profile: FullProfile, edits?: ResumeEdits): FullProfile {
  if (!edits) return profile;

  function apply<T extends { id: string }>(records: T[], changes?: Record<string, Partial<T>>) {
    return changes ? records.map((record) => ({ ...record, ...changes[record.id] })) : records;
  }

  return {
    ...profile,
    profile: { ...profile.profile, ...edits.profile },
    experiences: apply(profile.experiences, edits.experiences),
    projects: apply(profile.projects, edits.projects),
    educations: apply(profile.educations, edits.educations),
    certifications: apply(profile.certifications, edits.certifications),
    languages: apply(profile.languages, edits.languages)
  };
}
