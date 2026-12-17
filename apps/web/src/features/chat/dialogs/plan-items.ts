import {
  applyResumeEdits,
  recordLabel,
  resolveProposalText,
  resolveSkillSelection,
  type FullProfile,
  type TailoringPlan
} from '@contrate-me/shared';

/** Something the user can show or hide in the résumé. */
export interface PlanItem {
  id: string;
  label: string;
  included: boolean;
  /** A bullet, listed under its experience or project. */
  nested?: boolean;
}

export interface PlanItemGroup {
  title: string;
  items: PlanItem[];
}

/** Everything the résumé can show, hidden items included, in the order it prints them. */
export function planItemGroups(plan: TailoringPlan, profile: FullProfile): PlanItemGroup[] {
  const records = (items: (TailoringPlan['experiences'] | TailoringPlan['projects'])[number][]) =>
    items.flatMap((record): PlanItem[] => [
      { id: record.id, label: recordLabel(record), included: record.included },
      ...record.bullets.map((bullet) => ({
        id: bullet.id,
        label: resolveProposalText(bullet) || bullet.original,
        included: bullet.included,
        nested: true
      }))
    ]);
  const { educations, certifications, languages } = applyResumeEdits(profile, plan.resumeEdits);
  const summary = resolveProposalText(plan.summary);
  return [
    {
      title: 'Resumo',
      items: summary ? [{ id: 'summary', label: summary, included: plan.summary.included }] : []
    },
    { title: 'Experiências', items: records(plan.experiences) },
    { title: 'Projetos', items: records(plan.projects) },
    {
      title: 'Habilidades',
      items: plan.skillCategories.map((category) => ({
        id: category.id,
        label: `${category.name}: ${resolveSkillSelection(category).join(', ')}`,
        included: category.included
      }))
    },
    {
      title: 'Formação',
      items: educations.map(({ id, degree, institution }) => ({
        id,
        label: [degree, institution].filter(Boolean).join(' · '),
        included: plan.selectedEducationIds.includes(id)
      }))
    },
    {
      title: 'Certificações',
      items: certifications.map(({ id, name }) => ({
        id,
        label: name,
        included: plan.selectedCertificationIds.includes(id)
      }))
    },
    {
      title: 'Idiomas',
      items: languages.map(({ id, name }) => ({
        id,
        label: name,
        included: plan.selectedLanguageIds.includes(id)
      }))
    }
  ].filter(({ items }) => items.length > 0);
}
