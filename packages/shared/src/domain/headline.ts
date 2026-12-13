import type { HeadlineProposal, TailoringPlan } from '../schemas/application.js';
import type { FullProfile } from '../schemas/profile.js';
import { normalizeProposalText } from './proposal.js';

/**
 * The plan's headline item. Plans stored before the headline proposal have none:
 * their headline is the profile's, or the per-application edit they kept in
 * `resumeEdits.basics.headline`, which becomes an edited decision.
 */
export function planHeadline(
  plan: Pick<TailoringPlan, 'headline' | 'resumeEdits'>,
  basics: Pick<FullProfile['basics'], 'headline'>
): HeadlineProposal {
  if (plan.headline) return plan.headline;
  const original = basics.headline;
  const edited = plan.resumeEdits?.basics?.headline;
  const changed =
    edited !== undefined && normalizeProposalText(edited) !== normalizeProposalText(original);
  return {
    included: true,
    original,
    proposed: original,
    reason: '',
    decision: changed ? 'edited' : 'approved',
    finalText: changed ? edited : original
  };
}

/**
 * The plan with its headline item filled in (see `planHeadline`) and without the
 * legacy headline edit, so the headline has a single source in the plan.
 */
export function withPlanHeadline<T extends TailoringPlan>(
  plan: T,
  basics: Pick<FullProfile['basics'], 'headline'>
): T {
  const headline = planHeadline(plan, basics);
  const legacyEdit = plan.resumeEdits?.basics?.headline !== undefined;
  if (plan.headline && !legacyEdit) return plan;
  if (!legacyEdit) return { ...plan, headline };

  const { headline: _legacy, ...basicsEdits } = plan.resumeEdits?.basics ?? {};
  const { basics: _basics, ...otherEdits } = plan.resumeEdits ?? {};
  const resumeEdits = Object.keys(basicsEdits).length
    ? { ...otherEdits, basics: basicsEdits }
    : otherEdits;
  const { resumeEdits: _edits, ...rest } = plan;
  return {
    ...rest,
    headline,
    ...(Object.keys(resumeEdits).length ? { resumeEdits } : {})
  } as T;
}
