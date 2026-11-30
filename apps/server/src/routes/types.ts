import type { AuthContext } from '../auth.js';

/** Context variables installed by the shared `/api` auth middleware. */
export type AuthenticatedEnv = {
  Variables: { userId: string; auth: AuthContext };
};
