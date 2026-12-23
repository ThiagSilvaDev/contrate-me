/** What an invited person reads, both in the email and in the text an admin copies. */
export function inviteMessage({
  email,
  appUrl,
  invitedBy
}: {
  email: string;
  appUrl: string;
  /** Name or email of who invited; left out when the admin sends the text themselves. */
  invitedBy?: string;
}): string {
  const opening = invitedBy
    ? `${invitedBy} convidou você para o Contrate-me`
    : 'Você tem um convite para o Contrate-me';
  return [
    `${opening}, um app que adapta o seu currículo a cada vaga com ajuda de IA.`,
    `Para entrar, abra ${appUrl} e use este e-mail: ${email}`
  ].join('\n\n');
}
