/** Connection fields safe to return from a provider connect/update handler. */
export const connectionSelect = {
  id: true,
  provider: true,
  providerUserId: true,
  status: true,
  scopes: true,
  config: true,
  lastSyncedAt: true,
  syncStartedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;
