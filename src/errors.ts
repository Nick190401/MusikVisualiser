/** An error whose message is written for the user and can be shown as-is. */
export class UserFacingError extends Error {
  override name = 'UserFacingError';
}

export function messageOf(error: unknown, fallback: string): string {
  return error instanceof UserFacingError ? error.message : fallback;
}
