import { z } from 'zod';

export const ResumeSectionKeySchema = z.enum([
  'summary',
  'experiences',
  'projects',
  'skills',
  'educations',
  'certifications'
]);

export type ResumeSectionKey = z.infer<typeof ResumeSectionKeySchema>;

export const DEFAULT_RESUME_SECTION_ORDER: ResumeSectionKey[] = [
  'summary',
  'experiences',
  'projects',
  'skills',
  'educations',
  'certifications'
];

export const RESUME_SECTION_LABELS: Record<ResumeSectionKey, string> = {
  summary: 'Resumo Profissional',
  experiences: 'Experiência Profissional',
  projects: 'Projetos',
  skills: 'Habilidades Técnicas',
  educations: 'Formação Acadêmica',
  certifications: 'Certificações'
};

export const RESUME_SECTION_PRESETS: Record<'professional' | 'student', ResumeSectionKey[]> = {
  professional: ['summary', 'experiences', 'projects', 'skills', 'educations', 'certifications'],
  student: ['summary', 'educations', 'projects', 'skills', 'experiences', 'certifications']
};

const VALID_SECTION_KEYS = new Set<ResumeSectionKey>(DEFAULT_RESUME_SECTION_ORDER);

export function normalizeSectionOrder(order?: readonly ResumeSectionKey[]): ResumeSectionKey[] {
  if (!order || order.length === 0) {
    return [...DEFAULT_RESUME_SECTION_ORDER];
  }

  const result: ResumeSectionKey[] = [];
  const seen = new Set<ResumeSectionKey>();

  for (const key of order) {
    if (VALID_SECTION_KEYS.has(key) && !seen.has(key)) {
      seen.add(key);
      result.push(key);
    }
  }

  for (const key of DEFAULT_RESUME_SECTION_ORDER) {
    if (!seen.has(key)) {
      result.push(key);
    }
  }

  return result;
}
