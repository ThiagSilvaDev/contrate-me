import type { InviteRequest, InviteRequestInput } from '@vitfolio/shared';
import type { AppDatabase } from '../db/client.js';
import { HttpError } from '../lib/http-error.js';
import { WindowLimiter } from '../lib/window-limiter.js';
import { findActiveAccess } from '../repositories/access-repository.js';
import * as requestRepo from '../repositories/invite-request-repository.js';

const HOUR_MS = 60 * 60_000;
/** Several people can share an IP, such as the ones on one mobile network. */
const MAX_PER_IP_AN_HOUR = 10;
/** Keeps the admin's list readable whatever number of IPs someone has. */
const MAX_A_DAY = 200;

/** Requests for an invite: anyone sends one from the public page, and admins read them. */
export class InviteRequestService {
  private readonly byIp = new WindowLimiter(MAX_PER_IP_AN_HOUR, HOUR_MS);
  private readonly byDay = new WindowLimiter(MAX_A_DAY, 24 * HOUR_MS);

  constructor(private readonly db: AppDatabase) {}

  /**
   * Stores one request per email. The answer is the same whether or not the person already
   * asked or has access, so nobody can find out who uses the app.
   */
  async request({ email, website }: InviteRequestInput, clientIp: string): Promise<void> {
    const refused = new HttpError(429, 'Muitos pedidos agora. Tente de novo mais tarde.');
    if (!this.byIp.take(clientIp)) throw refused;
    // Only a program fills the field people cannot see. It is told that all went well.
    if (website) return;
    if (!this.byDay.take('all')) throw refused;
    if (await findActiveAccess(this.db, email)) return;
    await requestRepo.addInviteRequest(this.db, email);
  }

  async list(): Promise<InviteRequest[]> {
    return await requestRepo.listInviteRequests(this.db);
  }

  /** Forgets a request without telling the person, who may ask again. */
  async discard(id: string): Promise<InviteRequest[]> {
    await requestRepo.deleteInviteRequest(this.db, { id });
    return await this.list();
  }
}
