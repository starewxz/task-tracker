// Deliberately in-memory only (a plain module variable, not
// localStorage/sessionStorage) so the access token never persists across a
// page reload. The refresh-token cookie (HttpOnly, set by the backend) is
// what survives a reload; AuthProvider re-derives an access token from it
// on startup via POST /auth/refresh.
let accessToken: string | null = null;

export const accessTokenStore = {
  get: (): string | null => accessToken,
  set: (token: string | null): void => {
    accessToken = token;
  },
};
