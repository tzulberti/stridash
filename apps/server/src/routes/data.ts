import { Hono } from 'hono';
import { authAllowsMethod, requireAuth } from '../auth.js';
import type { Env } from '../env.js';
import { accountRoutes } from './account.js';
import { activityRoutes } from './activities.js';
import { exportRoutes } from './exports.js';
import { gearRoutes } from './gear.js';
import { measurementRoutes } from './measurements.js';
import { shareRoutes } from './shares.js';
import { tokenRoutes } from './tokens.js';
import type { AuthenticatedEnv } from './types.js';
import { wellnessRoutes } from './wellness.js';

/**
 * Authenticated data API. The shared middleware owns the user/scope check;
 * each domain module below owns only its routes and schemas.
 */
export function dataRoutes(env: Env): Hono<AuthenticatedEnv> {
  const routes = new Hono<AuthenticatedEnv>();

  routes.use('*', async (c, next) => {
    const auth = await requireAuth(c, env.STRIDASH_JWT_SECRET);
    c.set('userId', auth.userId);
    c.set('auth', auth);
    if (!authAllowsMethod(auth, c.req.method)) {
      return c.json(
        {
          error: 'Insufficient API token scope',
          detail: 'This token is read-only; create a write-scoped token for mutations.',
        },
        403,
      );
    }
    await next();
  });

  routes.route('/', accountRoutes());
  routes.route('/', exportRoutes());
  routes.route('/', tokenRoutes(env));
  routes.route('/', activityRoutes(env));
  routes.route('/', shareRoutes());
  routes.route('/', wellnessRoutes());
  routes.route('/', measurementRoutes());
  routes.route('/', gearRoutes());

  return routes;
}
