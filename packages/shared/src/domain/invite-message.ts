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
    ? `${invitedBy} convidou você para o Vitfolio`
    : 'Você tem um convite para o Vitfolio';
  return [
    `${opening}, um app que adapta o seu currículo a cada vaga com ajuda de IA.`,
    // Straight to the sign-in page: the home page of a visitor presents the app.
    `Para entrar, abra ${appUrl}/login e use este e-mail: ${email}`
  ].join('\n\n');
}
