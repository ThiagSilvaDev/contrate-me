/**
 * Something whoever runs the server has to fix before it can start. Its message is written
 * for them and never quotes stored data, so unlike other errors it goes to the log.
 */
export class StartupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StartupError';
  }
}
