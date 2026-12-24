import { z } from 'zod';

export const ApplicationOutcomeSchema = z.enum(['rejected', 'no_response', 'withdrawn']);
export const ApplicationTrackingStatusSchema = z.enum([
  'untracked',
  'submitted',
  'responded',
  'interview',
  'offer',
  ...ApplicationOutcomeSchema.options
]);
export const ApplicationTrackingInputSchema = z.object({ status: ApplicationTrackingStatusSchema });
export type ApplicationOutcome = z.infer<typeof ApplicationOutcomeSchema>;
export type ApplicationTrackingStatus = z.infer<typeof ApplicationTrackingStatusSchema>;

export const ApplicationTrackingSchema = z.object({
  submittedAt: z.string().nullable(),
  respondedAt: z.string().nullable(),
  interviewAt: z.string().nullable(),
  offerAt: z.string().nullable(),
  /** Terminal result. Milestones are kept so the stage it ended at stays known. */
  outcome: ApplicationOutcomeSchema.nullable(),
  outcomeAt: z.string().nullable()
});
export type ApplicationTracking = z.infer<typeof ApplicationTrackingSchema>;

/** Where the user found the job. A label the user picks: nothing is ever fetched from it. */
export const ApplicationSourceSchema = z.enum([
  'linkedin',
  'gupy',
  'indeed',
  'infojobs',
  'catho',
  'company_site',
  'referral',
  'recruiter',
  'other'
]);
export type ApplicationSource = z.infer<typeof ApplicationSourceSchema>;

/** Body and answer of `PATCH /api/applications/:id/source`; null clears it. */
export const ApplicationSourceInputSchema = z.object({
  source: ApplicationSourceSchema.nullable()
});
export type ApplicationSourceInput = z.infer<typeof ApplicationSourceInputSchema>;
