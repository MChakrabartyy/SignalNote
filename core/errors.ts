/** An error whose message is safe and useful to show the person who caused it. */
export class UserError extends Error {
  readonly status: 400 | 401 | 403 | 404 | 413 | 422 | 429;
  readonly code: string;
  readonly retryAfter: number | undefined;
  constructor(status: UserError["status"], code: string, message: string, retryAfter?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}
