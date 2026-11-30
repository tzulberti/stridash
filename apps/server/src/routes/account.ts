import { Hono } from 'hono';
import { z } from 'zod';
import { requireRecentInteractiveAuth } from '../auth.js';
import { prisma } from '../db.js';
import type { AuthenticatedEnv } from './types.js';

/** Save account preferences — a typed column per setting on
 * user_preferences (no jsonb). Partial updates; unknown keys are 400s. */
const preferencesSchema = z.object({
  units: z.enum(['km', 'mi']).optional(),
  theme: z.enum(['dark', 'light']).optional(),
  language: z
    .enum(['en', 'es', 'pt', 'fr', 'de', 'it', 'nl', 'ru', 'ja', 'ko', 'zh', 'hi'])
    .optional(),
});

/**
 * Chart configuration for the activity page (the Settings tab's per-provider
 * chart lists): for one provider, the FULL ordered channel list with a visible
 * flag each — array order is display order, and hidden channels keep their slot
 * so re-showing them doesn't reshuffle the layout. The body replaces that
 * provider's rows wholesale; a provider left untouched (or emptied) falls back
 * to "every channel visible, in the app's canonical order". Providers are the
 * series-bearing ones — OMRON stores measurements and MANUAL rows carry none.
 */
const chartChannelsSchema = z.object({
  channels: z
    .array(
      z.object({
        key: z.enum([
          'speedMs',
          'hrBpm',
          'powerW',
          'cadenceRpm',
          'altitudeM',
          'temperatureC',
          'respirationRate',
          'staminaPct',
          'stepLengthM',
          'verticalOscillationM',
          'stanceTimePct',
          'verticalRatioPct',
        ]),
        visible: z.boolean(),
      }),
    )
    .max(32),
});

const CHART_PROVIDERS = ['GARMIN', 'ZWIFT', 'IGPSPORT', 'STRAVA'] as const;

export function accountRoutes(): Hono<AuthenticatedEnv> {
  const routes = new Hono<AuthenticatedEnv>();

  routes.get('/me', async (c) => {
    const userId = c.get('userId');
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, displayName: true, createdAt: true, preferences: true },
    });
    if (!user) return c.json({ error: 'Not found' }, 404);
    // per-provider chart configuration (rows only exist where the user
    // customized; absent provider = canonical order, all channels visible)
    const chartPrefs = await prisma.chartChannelPref.findMany({
      where: { userId },
      orderBy: [{ provider: 'asc' }, { position: 'asc' }],
    });
    const chartChannels: Record<string, Array<{ key: string; visible: boolean }>> = {};
    for (const pref of chartPrefs) {
      (chartChannels[pref.provider] ??= []).push({ key: pref.channel, visible: pref.visible });
    }
    // a user without a preferences row (pre-migration edge) reads as defaults
    const { preferences, ...account } = user;
    return c.json({
      ...account,
      createdAt: user.createdAt.toISOString(),
      preferences: {
        units: preferences?.units ?? 'km',
        theme: preferences?.theme ?? 'dark',
        language: preferences?.language ?? 'en',
        chartChannels,
      },
    });
  });

  routes.patch('/me', async (c) => {
    const parsed = preferencesSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json({ error: 'Invalid body', detail: parsed.error.flatten().fieldErrors }, 400);
    if (Object.keys(parsed.data).length === 0) return c.json({ error: 'Nothing to update' }, 400);

    const userId = c.get('userId');
    try {
      const preferences = await prisma.userPreferences.upsert({
        where: { userId },
        create: { userId, ...parsed.data },
        update: parsed.data,
      });
      return c.json({
        preferences: {
          units: preferences.units,
          theme: preferences.theme,
          language: preferences.language,
        },
      });
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: string }).code === 'P2003'
      ) {
        // FK violation = the user row is gone (deleted account, stale token)
        return c.json({ error: 'Not found' }, 404);
      }
      throw err;
    }
  });

  routes.put('/preferences/charts/:provider', async (c) => {
    const provider = c.req.param('provider');
    if (!CHART_PROVIDERS.includes(provider as (typeof CHART_PROVIDERS)[number])) {
      return c.json({ error: 'Unknown provider' }, 404);
    }
    const parsed = chartChannelsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json({ error: 'Invalid body', detail: parsed.error.flatten().fieldErrors }, 400);
    const keys = parsed.data.channels.map((ch) => ch.key);
    if (new Set(keys).size !== keys.length) {
      return c.json({ error: 'Duplicate channel' }, 400);
    }

    const userId = c.get('userId');
    await prisma.$transaction([
      prisma.chartChannelPref.deleteMany({ where: { userId, provider: provider as never } }),
      prisma.chartChannelPref.createMany({
        data: parsed.data.channels.map((ch, position) => ({
          userId,
          provider: provider as never,
          channel: ch.key,
          position,
          visible: ch.visible,
        })),
      }),
    ]);
    return c.json({ chartChannels: { [provider]: parsed.data.channels } });
  });

  /** Hard delete: the user row cascades to connections, activities,
   * measurements, sleep, wellness, gear, components and refresh tokens
   * (every FK from users is ON DELETE CASCADE). Irreversible. */
  routes.delete('/me', async (c) => {
    requireRecentInteractiveAuth(c.get('auth'));
    try {
      await prisma.user.delete({ where: { id: c.get('userId') } });
    } catch (err) {
      // A stale token can reach this after the account is already gone.
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: string }).code === 'P2025'
      ) {
        return c.json({ error: 'Not found' }, 404);
      }
      throw err;
    }
    return c.json({ ok: true });
  });

  return routes;
}
