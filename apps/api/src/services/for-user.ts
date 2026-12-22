/**
 * Builds a service that works for one user. Services that touch a user's data exist only
 * in this form, so no route can reach that data without saying whose it is.
 */
export type ForUser<T> = (userId: string) => T;
