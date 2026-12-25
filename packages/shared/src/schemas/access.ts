import { z } from 'zod';
import { MonthlyBudgetUsdSchema } from './settings.js';

export const USER_ROLES = ['member', 'admin'] as const;
export const UserRoleSchema = z.enum(USER_ROLES);
export type UserRole = z.infer<typeof UserRoleSchema>;

/** `GET /api/session`: who is signed in. */
export const SessionUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: UserRoleSchema
});
export type SessionUser = z.infer<typeof SessionUserSchema>;

/** `GET /api/auth/options`: what the sign-in page may offer. Public. */
export const SignInOptionsSchema = z.object({ google: z.boolean() });
export type SignInOptions = z.infer<typeof SignInOptionsSchema>;

/** Length of the one-time code sent by email. */
export const SIGN_IN_CODE_LENGTH = 6;

/** `code` of the error for a request without a valid session. */
export const UNAUTHENTICATED_CODE = 'UNAUTHENTICATED';
/** `code` of the error for an email that has no invite. */
export const NOT_INVITED_CODE = 'NOT_INVITED';

/** The email as invites and users store it. */
export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Informe um e-mail válido.')
  .max(254, 'Informe um e-mail válido.');

/** One person's monthly AI limit: the app default, an amount of their own, or none. */
export const UserLimitSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('default') }),
  z.object({ kind: z.literal('custom'), usd: z.number().positive().max(10_000) }),
  z.object({ kind: z.literal('none') })
]);
export type UserLimit = z.infer<typeof UserLimitSchema>;

export const INVITE_STATUSES = ['pending', 'active', 'removed'] as const;

/** A person who may sign in (`pending` until the first time) or was removed. */
export const InviteSchema = z.object({
  id: z.string(),
  email: z.string(),
  /** Name of their account; empty until they sign in, and for most people who use codes. */
  name: z.string(),
  role: UserRoleSchema,
  status: z.enum(INVITE_STATUSES),
  limit: UserLimitSchema,
  /** Estimated AI spend in the current UTC calendar month. */
  monthSpentUsd: z.number().nonnegative(),
  createdAt: z.string(),
  /** Accurate to a few minutes; null for someone who never signed in. */
  lastSeenAt: z.string().nullable(),
  /** The signed-in admin and the `ADMIN_EMAIL` account cannot be removed or demoted. */
  protected: z.boolean()
});
export type Invite = z.infer<typeof InviteSchema>;
export const InviteListSchema = z.array(InviteSchema);

export const CreateInviteInputSchema = z.object({
  email: EmailSchema,
  role: UserRoleSchema.default('member'),
  /** Left out, a new person follows the default and one invited again keeps what they had. */
  limit: UserLimitSchema.optional()
});
export type CreateInviteInput = z.infer<typeof CreateInviteInputSchema>;

/** After inviting or writing again: the invite stands even when its email could not be sent. */
export const InviteResultSchema = z.object({
  invites: InviteListSchema,
  emailSent: z.boolean()
});
export type InviteResult = z.infer<typeof InviteResultSchema>;

/** `POST /api/invite-requests`: someone without access asks for an invite. Public. */
export const InviteRequestInputSchema = z.object({
  email: EmailSchema,
  /** Hidden on the page, so only a program that fills every field sends it. */
  website: z.string().max(200).optional()
});
export type InviteRequestInput = z.infer<typeof InviteRequestInputSchema>;

/** Someone waiting for an admin to invite them. */
export const InviteRequestSchema = z.object({
  id: z.string(),
  email: z.string(),
  requestedAt: z.string()
});
export type InviteRequest = z.infer<typeof InviteRequestSchema>;
export const InviteRequestListSchema = z.array(InviteRequestSchema);

export const UpdateInviteInputSchema = z
  .object({ role: UserRoleSchema.optional(), limit: UserLimitSchema.optional() })
  .refine(({ role, limit }) => role !== undefined || limit !== undefined, 'Nada para alterar.');
export type UpdateInviteInput = z.infer<typeof UpdateInviteInputSchema>;

/** `GET /api/admin/settings`: what only an admin sees and changes. */
export const AdminSettingsSchema = z.object({
  /** App-wide monthly AI spend cap in USD; null means no cap. */
  monthlyBudgetUsd: MonthlyBudgetUsdSchema,
  /** Limit of everyone without one of their own; null means no limit. */
  defaultUserLimitUsd: MonthlyBudgetUsdSchema,
  /** Estimated AI spend of everyone in the current UTC calendar month. */
  monthSpentUsd: z.number().nonnegative()
});
export type AdminSettings = z.infer<typeof AdminSettingsSchema>;

export const UpdateAdminSettingsInputSchema = z.object({
  monthlyBudgetUsd: MonthlyBudgetUsdSchema.optional(),
  defaultUserLimitUsd: MonthlyBudgetUsdSchema.optional()
});
export type UpdateAdminSettingsInput = z.infer<typeof UpdateAdminSettingsInputSchema>;
