/**
 * Canonicalizes an email address the same way everywhere it's looked up or
 * stored (register, login, and any future by-email lookup), so
 * "Jane@Example.com" and "jane@example.com" always resolve to one account.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
