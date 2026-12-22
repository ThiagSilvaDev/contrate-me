/** Delivers the app's emails. Implementations: SMTP here, the terminal in `src/dev`. */
export interface EmailSender {
  sendSignInCode(message: { to: string; code: string }): Promise<void>;
}
