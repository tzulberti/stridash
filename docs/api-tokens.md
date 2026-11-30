# API tokens

Long-lived per-user tokens for MCP servers and automation. Browser sessions use
the short-lived JWT + rotating refresh token; API tokens are separate and are
not accepted by `/api/auth/refresh`.

## Scopes

| Scope | Access |
|---|---|
| `read` | safe methods: `GET`, `HEAD`, `QUERY` (default) |
| `write` | read + mutations (manual data, sync/resync, connections, preferences) |

API tokens never gain account deletion or token-management access. Those
operations require a browser/mobile session created by a login in the last
**five minutes**; refreshing an access token does **not** reset that clock.

## Create

```http
POST /api/tokens
Authorization: Bearer <browser JWT>
Content-Type: application/json

{ "name": "MCP home server", "scopes": ["read"], "expiresInDays": 90 }
```

`scopes` is optional and defaults to `["read"]`, which is what MCP needs.
Request `["write"]` explicitly for automation that mutates data; the stored
scopes are then `["read", "write"]`. `expiresInDays` is optional (max 3650);
omit it for a non-expiring token. The response includes the raw `sdat_…` token
**once**; only its SHA-256 hash is stored. The `prefix` and `scopes` are safe to
show in a token list.

## Use

Send it exactly like a JWT:

```http
Authorization: Bearer sdat_…
```

A read token is accepted by feed/detail, measurement, sleep, wellness, gear,
connection-status and export routes. A write token also reaches mutations such
as manual measurements, sync triggers, resync, preferences and provider
connections. `lastUsedAt` is updated at most every five minutes.

## List / revoke

```http
GET /api/tokens
DELETE /api/tokens/{id}
```

Both require a recent interactive login and are rejected for API tokens.
Listing never returns the hash or raw value. Revoking deletes the row
immediately; existing requests already past authentication may finish, but the
next request gets `401`.

## Security notes

- Treat a token like a password; store it in the client's secret store.
- Tokens are scoped to one user and inherit that user's ownership checks.
- Tokens created before scopes existed were migrated to **read-only**; recreate
  them with `write` if they need automation mutations.
- Account deletion cascades all tokens.
- Rotate by creating a new token, switching the client, then revoking the old
  one.
