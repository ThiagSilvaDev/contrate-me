import nodemailer from 'nodemailer';
import { inviteMessage } from '@contrate-me/shared';
import type { SmtpConfig } from '../../config.js';
import type { EmailSender } from './email-sender.js';

/** Minutes a sign-in code lasts, also shown in the email. */
export const SIGN_IN_CODE_MINUTES = 5;

/** The library waits minutes by default, and an admin waits for the invite to be sent. */
const TIMEOUTS = { connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 };

/** Sends through any SMTP server, so no email provider is built in. */
export function createSmtpEmailSender({ url, from }: SmtpConfig): EmailSender {
  const transport = nodemailer.createTransport({ url, ...TIMEOUTS });
  return {
    async sendSignInCode({ to, code }) {
      await transport.sendMail({
        from,
        to,
        subject: `${code} é o seu código do Contrate-me`,
        text: [
          `Seu código para entrar no Contrate-me é ${code}.`,
          `Ele vale por ${SIGN_IN_CODE_MINUTES} minutos e só pode ser usado uma vez.`,
          'Se você não pediu este código, ignore este e-mail.'
        ].join('\n\n')
      });
    },
    async sendInvite({ to, invitedBy, appUrl }) {
      await transport.sendMail({
        from,
        to,
        subject: 'Seu convite para o Contrate-me',
        text: [
          inviteMessage({ email: to, appUrl, invitedBy }),
          'Se você não esperava este convite, ignore este e-mail.'
        ].join('\n\n')
      });
    }
  };
}
