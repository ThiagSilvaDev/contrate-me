import { z } from 'zod';

export const ApplicationOutcomeSchema = z.enum([
  'accepted',
  'rejected',
  'no_response',
  'withdrawn'
]);
export const ApplicationTrackingStatusSchema = z.enum([
  'untracked',
  'submitted',
  'responded',
  'interview',
  'offer',
  ...ApplicationOutcomeSchema.options
]);
export type ApplicationOutcome = z.infer<typeof ApplicationOutcomeSchema>;
export type ApplicationTrackingStatus = z.infer<typeof ApplicationTrackingStatusSchema>;

export const ApplicationTrackingSchema = z.object({
  /** The four steps, each with the moment the user registered it. */
  submittedAt: z.string().nullable(),
  respondedAt: z.string().nullable(),
  interviewAt: z.string().nullable(),
  offerAt: z.string().nullable(),
  /** When the interview takes place, or took; null while the user does not know. */
  interviewDate: z.string().nullable(),
  /** The last time the user asked the company for news. */
  followedUpAt: z.string().nullable(),
  /** The user chose not to be asked about it again before this day. */
  remindAt: z.string().nullable(),
  /** Terminal result. Milestones are kept so the stage it ended at stays known. */
  outcome: ApplicationOutcomeSchema.nullable(),
  outcomeAt: z.string().nullable()
});
export type ApplicationTracking = z.infer<typeof ApplicationTrackingSchema>;

const MomentSchema = z.string().datetime({ offset: true });

/** Body of `PATCH /api/applications/:id/tracking`: one thing that happened. */
export const ApplicationTrackingInputSchema = z.union([
  z.object({
    status: ApplicationTrackingStatusSchema,
    /** Goes with `interview`; without it, the user does not know the date yet. */
    interviewDate: MomentSchema.nullish()
  }),
  /** The user has just asked the company for news. */
  z.object({ followedUp: z.literal(true) }),
  z.object({ remindAt: MomentSchema })
]);
export type ApplicationTrackingInput = z.infer<typeof ApplicationTrackingInputSchema>;

/**
 * Body of `PUT /api/applications/:id/tracking`: what the application had before a change the
 * user takes back. Nothing but giving up comes before the send.
 */
export const RestoredTrackingSchema = z
  .object({
    submittedAt: MomentSchema.nullable(),
    respondedAt: MomentSchema.nullable(),
    interviewAt: MomentSchema.nullable(),
    offerAt: MomentSchema.nullable(),
    interviewDate: MomentSchema.nullable(),
    followedUpAt: MomentSchema.nullable(),
    remindAt: MomentSchema.nullable(),
    outcome: ApplicationOutcomeSchema.nullable(),
    outcomeAt: MomentSchema.nullable()
  } satisfies Record<keyof ApplicationTracking, z.ZodTypeAny>)
  .refine(({ submittedAt, outcome, outcomeAt, ...later }) => {
    if (Boolean(outcome) !== Boolean(outcomeAt)) return false;
    if (submittedAt) return true;
    return (!outcome || outcome === 'withdrawn') && Object.values(later).every((date) => !date);
  });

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
