import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSmtpEmailSender } from '../../services/email/smtp-email-sender.js';

const { createTransport, sendMail } = vi.hoisted(() => {
  const sendMail = vi.fn();
  return { sendMail, createTransport: vi.fn(() => ({ sendMail })) };
});
vi.mock('nodemailer', () => ({ default: { createTransport } }));

const SMTP = {
  url: 'smtps://user:pass@smtp.exemplo.com',
  from: 'Contrate-me <ola@exemplo.com>'
};

describe('createSmtpEmailSender', () => {
  beforeEach(() => {
    sendMail.mockReset().mockResolvedValue({});
    createTransport.mockClear();
  });

  it('connects to the configured server and gives up on one that does not answer', () => {
    createSmtpEmailSender(SMTP);
    const [options] = createTransport.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(options.url).toBe(SMTP.url);
    // An admin waits for the invite: the library's own limits are minutes long.
    for (const limit of ['connectionTimeout', 'greetingTimeout', 'socketTimeout']) {
      expect(options[limit], limit).toBeGreaterThan(0);
      expect(options[limit], limit).toBeLessThanOrEqual(30_000);
    }
  });

  it('sends the code where it can be read from a notification, and says how long it lasts', async () => {
    await createSmtpEmailSender(SMTP).sendSignInCode({ to: 'ana@exemplo.com', code: '123456' });
    expect(sendMail).toHaveBeenCalledExactlyOnceWith({
      from: SMTP.from,
      to: 'ana@exemplo.com',
      subject: '123456 é o seu código do Contrate-me',
      text: expect.stringMatching(/123456[^]*5 minutos[^]*Se você não pediu este código/)
    });
  });

  it('invites with who sent it, where to go and which address to use', async () => {
    await createSmtpEmailSender(SMTP).sendInvite({
      to: 'ana@exemplo.com',
      invitedBy: 'Marina',
      appUrl: 'https://app.exemplo.com'
    });
    const [email] = sendMail.mock.calls[0] as [{ to: string; subject: string; text: string }];
    expect(email).toMatchObject({
      to: 'ana@exemplo.com',
      subject: 'Seu convite para o Contrate-me'
    });
    expect(email.text).toContain('Marina convidou você');
    expect(email.text).toContain('https://app.exemplo.com');
    expect(email.text).toContain('use este e-mail: ana@exemplo.com');
  });

  it('passes a failure on, so an invite is never reported as sent', async () => {
    sendMail.mockRejectedValue(new Error('connection refused'));
    const sender = createSmtpEmailSender(SMTP);
    await expect(
      sender.sendInvite({ to: 'ana@exemplo.com', invitedBy: 'Marina', appUrl: 'https://x' })
    ).rejects.toThrow('connection refused');
  });
});
