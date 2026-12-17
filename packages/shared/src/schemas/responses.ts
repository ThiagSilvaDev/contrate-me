import { z } from 'zod';
import { ApplicationSummarySchema } from './application.js';

/**
 * Bodies of HTTP responses that have no schema of their own elsewhere. Other
 * responses reuse their record schema: `ApplicationDetailSchema`,
 * `FullProfileSchema`, `ChatThreadSchema`, `ChatMutationResultSchema`, `HealthResponseSchema`…
 */

/** Body of every failed request, written by the API's error handler. */
export const ApiErrorBodySchema = z.object({
  error: z.string(),
  /** Machine-readable reason, when the failure has one. */
  code: z.string().optional(),
  /** Extra context, such as validation issues. */
  details: z.unknown().optional()
});
export type ApiErrorBody = z.infer<typeof ApiErrorBodySchema>;

/** Body of requests that only acknowledge, such as deletes. */
export const OkResponseSchema = z.object({ ok: z.literal(true) });
export type OkResponse = z.infer<typeof OkResponseSchema>;

/** `GET /api/applications`. */
export const ApplicationSummaryListSchema = z.array(ApplicationSummarySchema);
export type ApplicationSummaryList = z.infer<typeof ApplicationSummaryListSchema>;
