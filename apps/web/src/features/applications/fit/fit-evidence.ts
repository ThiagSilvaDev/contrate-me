import {
  fitFromPlan,
  NO_REFINEMENT_CHANGES_NOTE,
  TIMELINE_EVIDENCE_PREFIX,
  type ApplicationDetail,
  type FitAssessment,
  type FitRequirement,
  type FullProfile,
  type TailoringPlan
} from '@contrate-me/shared';

/** A profile record cited as evidence, and where it appears in the review. */
export interface EvidenceRef {
  id: string;
  /** Short name of the record, e.g. "Backend Dev · Fintech X". */
  label: string;
  /** The cited text itself (a bullet) or a compact description of the record. */
  detail: string;
  /** DOM id of the review element that shows this record. */
  targetId: string;
}

export const reviewItemId = (id: string) => `review-item-${id}`;

export function buildEvidenceIndex(profile: FullProfile): Map<string, EvidenceRef> {
  const index = new Map<string, EvidenceRef>();
  const add = (ref: EvidenceRef) => index.set(ref.id, ref);

  add({
    id: profile.basics.id,
    label: 'Resumo do perfil',
    detail: profile.basics.headline || profile.basics.summary,
    targetId: 'review-summary'
  });
  for (const exp of profile.experiences) {
    const label = [exp.role, exp.company].filter(Boolean).join(' · ');
    add({ id: exp.id, label, detail: label, targetId: reviewItemId(exp.id) });
    for (const bullet of exp.bullets) {
      add({ id: bullet.id, label, detail: bullet.content, targetId: reviewItemId(bullet.id) });
    }
  }
  for (const project of profile.projects) {
    const label = `Projeto ${project.name}`;
    const detail = [project.roleOrContext, project.techStack.join(', ')]
      .filter(Boolean)
      .join(' · ');
    add({ id: project.id, label, detail: detail || label, targetId: reviewItemId(project.id) });
    for (const bullet of project.bullets) {
      add({ id: bullet.id, label, detail: bullet.content, targetId: reviewItemId(bullet.id) });
    }
  }
  for (const edu of profile.educations) {
    add({
      id: edu.id,
      label: 'Formação',
      detail: [edu.degree, edu.fieldOfStudy, edu.institution].filter(Boolean).join(' · '),
      targetId: 'review-education'
    });
  }
  for (const cert of profile.certifications) {
    add({
      id: cert.id,
      label: 'Certificação',
      detail: [cert.name, cert.issuer].filter(Boolean).join(' · '),
      targetId: 'review-certifications'
    });
  }
  for (const language of profile.languages) {
    add({
      id: language.id,
      label: 'Idioma',
      detail: [language.name, language.proficiency].filter(Boolean).join(' · '),
      targetId: 'review-languages'
    });
  }
  for (const category of profile.skillCategories) {
    add({
      id: category.id,
      label: `Habilidades · ${category.name}`,
      detail: category.skills.join(', '),
      targetId: 'review-skills'
    });
  }
  return index;
}

/** Years of experience the API computed from the experience dates. */
function timelineRef(id: string): EvidenceRef {
  return {
    id,
    label: 'Tempo de experiência',
    detail: 'Calculado a partir das datas das experiências do perfil.',
    // The summary is the only résumé text that may state it.
    targetId: 'review-summary'
  };
}

/**
 * Evidence that still exists in the profile; deleted records are dropped.
 * Computed timeline evidence is not a profile record but stays visible.
 */
export function resolveEvidence(
  requirement: Pick<FitRequirement, 'evidenceIds'>,
  index: Map<string, EvidenceRef>
): EvidenceRef[] {
  return requirement.evidenceIds.flatMap(
    (id) => index.get(id) ?? (id.startsWith(TIMELINE_EVIDENCE_PREFIX) ? [timelineRef(id)] : [])
  );
}

/** The latest diagnosis; older applications only kept it inside the plan. */
export function resolveFit(
  application: Pick<ApplicationDetail, 'fitAssessment' | 'tailoringPlan'> | null
): FitAssessment | null {
  return application?.fitAssessment ?? fitFromPlan(application?.tailoringPlan) ?? null;
}

const STATUS_RANK = { missing: 0, partial: 1, supported: 2 } as const;

/** Gaps first (required before preferred), then partial evidence, then proven requirements. */
export function sortRequirements<T extends Pick<FitRequirement, 'status' | 'priority'>>(
  requirements: T[]
): T[] {
  return [...requirements].sort(
    (a, b) =>
      STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
      Number(b.priority === 'required') - Number(a.priority === 'required')
  );
}

export interface FitCounts {
  required: number;
  requiredProven: number;
  supported: number;
  partial: number;
  missing: number;
}

export function countFit(requirements: FitRequirement[]): FitCounts {
  const required = requirements.filter(({ priority }) => priority === 'required');
  return {
    required: required.length,
    requiredProven: required.filter(({ status }) => status === 'supported').length,
    supported: requirements.filter(({ status }) => status === 'supported').length,
    partial: requirements.filter(({ status }) => status === 'partial').length,
    missing: requirements.filter(({ status }) => status === 'missing').length
  };
}

/** Instruction the AI assistant receives when the user asks for help with a requirement. */
export function requirementInstruction(
  requirement: Pick<FitRequirement, 'text' | 'status'>,
  evidence: EvidenceRef[]
): string {
  const sources = [...new Set(evidence.map(({ label }) => label))].join('; ');
  if (requirement.status === 'missing') {
    return `Procure no meu perfil fatos que comprovem "${requirement.text}" e dê destaque a eles. Se não houver evidência, mantenha o texto atual.`;
  }
  return `Dê mais destaque ao requisito "${requirement.text}"${
    sources ? ` usando as evidências de ${sources}` : ''
  }, sem acrescentar fatos que não estejam no perfil.`;
}

/** Requirements an instruction asks to highlight: those it quotes, as `requirementInstruction` does. */
export function targetedRequirementIds(
  instruction: string,
  requirements: Pick<FitRequirement, 'id' | 'text'>[]
): string[] {
  return requirements
    .filter(({ text }) => text && instruction.includes(`"${text}"`))
    .map(({ id }) => id);
}

/** Requirements that an applied AI refinement was asked to highlight in this resume. */
export function highlightedRequirementIds(
  plan: Pick<TailoringPlan, 'refinementHistory'>,
  requirements: Pick<FitRequirement, 'id' | 'text'>[]
): Set<string> {
  return new Set(
    plan.refinementHistory.flatMap(({ instruction, note }) =>
      note === NO_REFINEMENT_CHANGES_NOTE ? [] : targetedRequirementIds(instruction, requirements)
    )
  );
}

export function keywordInstruction(keyword: string): string {
  return `Incorpore a palavra-chave "${keyword}" apenas nos itens em que o meu perfil já comprova esse termo.`;
}
