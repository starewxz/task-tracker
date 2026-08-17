// What the JWT strategy attaches to the request. Deliberately just the
// user id — the access-token payload carries nothing else, so this is all
// that's available without an extra DB round trip per request.
export interface AuthenticatedUser {
  id: string;
}
