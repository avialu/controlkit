# Backend

Node.js + Express + PostgreSQL service. It exposes two surface areas:

- **`/sdk/*`** — consumed by the Android SDK. API‑key authenticated, rate limited.
- **`/portal/*`** — consumed by the developer portal. CRUD + release endpoints (unauthenticated in
  the MVP).

The [`backend/README.md`](../backend/README.md) is the quick‑start; this page is the complete
reference.

## App structure

`src/index.js` starts the HTTP server; `src/app.js` builds the Express app: it enables CORS
(origins from `CORS_ORIGIN`), parses JSON bodies (1 MB limit), logs with morgan, mounts a
`GET /health` check, mounts `/sdk` and `/portal`, and finishes with a 404 handler and a central
error handler. Controllers are thin HTTP wrappers; all logic lives in `src/services/*`.

## Authentication

| Surface | Auth |
|---------|------|
| `GET /sdk/config` | **API key required.** Header `x-api-key: ck_…` (or `?apiKey=ck_…`). |
| `/portal/*` | **None (MVP).** Writes accept a `userName` field so the audit log stays meaningful. |
| `GET /health` | None. |

The `apiKeyAuth` middleware looks up the key in `api_keys`, and if a request also passes
`?environment=`, it must match the key's environment (otherwise `403`). On success it attaches
`req.apiKey = { project_id, environment }`. Errors: `401` missing/invalid key, `403` environment
mismatch.

> Portal endpoints are intentionally open for the MVP. A real deployment would put auth (JWT /
> sessions / OAuth) in front of `/portal/*`; the data model already records *who* did *what* via
> `userName`, so adding real identities is additive. See [Design rationale](#design-rationale).

### Rate limiting

`/sdk/*` is rate limited to **60 requests/min per IP** (`express-rate-limit`). Responses include
`RateLimit-*` headers; exceeding the limit returns `429` with `{ "error": "Too many requests —
slow down." }`. `/portal/*` is not rate limited.

## Endpoints

### SDK

#### `GET /sdk/config`

Returns the latest **published** config document for the key's environment.

- **Auth:** `x-api-key` header (or `?apiKey=`).
- **Query:** `environment` (optional; must match the key's env if provided).
- **200 response:**

  ```json
  {
    "version": 3,
    "environment": "production",
    "features": { "dark_mode": false, "show_buy_button": true },
    "config":   { "welcome_text": "ControlKit Store", "max_items": 8 }
  }
  ```

`version` is the published version being served. If the project has **no** published version yet,
the endpoint falls back to the live (draft) tables and returns `version: 0` so a brand‑new project
still works out of the box; after the first publish, only published state is served. See
[Configuration generation](#configuration-generation).

### Portal — Projects & API keys

| Method & path | Body / query | Description |
|---------------|--------------|-------------|
| `GET /portal/projects` | — | List all projects (newest first). |
| `POST /portal/projects` | `{ name, userName }` | Create a project. Auto‑mints a `production` API key so it's immediately usable. |
| `GET /portal/projects/:id/api-keys` | — | List a project's API keys. |
| `POST /portal/projects/:id/api-keys` | `{ environment, userName }` | Generate a new API key for an environment (creating that environment if new). |
| `GET /portal/projects/:id/environments` | — | Distinct environment names in use for the project (union of api_keys/flags/config). |

### Portal — Feature flags

| Method & path | Body / query | Description |
|---------------|--------------|-------------|
| `GET /portal/flags` | `?projectId=&environment=` | List flags for a (project, environment). |
| `POST /portal/flags` | `{ projectId, name, enabled, environment, userName }` | Create a flag. |
| `PUT /portal/flags/:id` | `{ enabled?, name?, userName }` | Update a flag (enabled and/or name). |
| `DELETE /portal/flags/:id` | `{ userName }` | Delete a flag. Returns `204`. |

### Portal — Remote config

| Method & path | Body / query | Description |
|---------------|--------------|-------------|
| `GET /portal/config` | `?projectId=&environment=` | List config values; each row includes a `decoded_value` typed per its `type`. |
| `POST /portal/config` | `{ projectId, key, value, type, environment, userName }` | Create a value. `type` ∈ `string \| int \| boolean \| json`. |
| `PUT /portal/config/:id` | `{ value?, type?, userName }` | Update a value and/or its type. |
| `DELETE /portal/config/:id` | `{ userName }` | Delete a value. Returns `204`. |

Values are stored as TEXT and encoded/decoded by `type` (`int`→number, `boolean`→bool,
`json`→parsed, `string`→as‑is).

### Portal — Versions & releases

| Method & path | Body / query | Description |
|---------------|--------------|-------------|
| `GET /portal/draft-status` | `?projectId=&environment=` | `{ publishedVersion, draftCount }` — net number of unpublished changes vs. the last published snapshot. |
| `GET /portal/versions` | `?projectId=&environment=&publishedOnly=&limit=` | List versions (newest first). |
| `GET /portal/versions/:id` | — | One version including its full `snapshot`. |
| `POST /portal/publish` | `{ projectId, environment, note, userName }` | Snapshot current draft state as a new published version. **`note` is required.** |
| `POST /portal/promote` | `{ sourceVersionId, targetEnvironment, note?, userName }` | Copy a published version into another environment and publish it there. |
| `POST /portal/rollback` | `{ sourceVersionId, note?, userName }` | Re‑apply an earlier published version in the **same** environment as a new published version. |

### Portal — Audit

| Method & path | Body / query | Description |
|---------------|--------------|-------------|
| `GET /portal/audit-logs` | `?projectId=&limit=` (default 100) | Audit entries, newest first. |

### Error shape

All errors return `{ "error": "<message>" }` with an appropriate status (`400` validation, `401`
auth, `403` environment mismatch, `404` not found, `429` rate limit, `500` server). `5xx` errors
are logged server‑side.

## Database schema

PostgreSQL, created by `migrations/001_init.sql` and extended by `migrations/002_versions_publish.sql`
(run via `npm run migrate`). All tables cascade‑delete from `projects`.

```mermaid
erDiagram
    projects ||--o{ api_keys : has
    projects ||--o{ flags : has
    projects ||--o{ config_values : has
    projects ||--o{ config_versions : has
    projects ||--o{ audit_logs : has

    projects {
        uuid id PK
        varchar name
        timestamptz created_at
    }
    api_keys {
        uuid id PK
        uuid project_id FK
        varchar key UK
        varchar environment
        timestamptz created_at
    }
    flags {
        uuid id PK
        uuid project_id FK
        varchar name
        boolean enabled
        varchar environment
        timestamptz updated_at
    }
    config_values {
        uuid id PK
        uuid project_id FK
        varchar key
        text value
        varchar type
        varchar environment
        timestamptz updated_at
    }
    config_versions {
        uuid id PK
        uuid project_id FK
        int version
        varchar environment
        jsonb snapshot
        varchar note
        boolean is_published
        varchar user_name
        timestamptz published_at
    }
    audit_logs {
        uuid id PK
        uuid project_id FK
        varchar entity_type
        uuid entity_id
        varchar action
        jsonb old_value
        jsonb new_value
        varchar user_name
        timestamptz timestamp
    }
```

Key constraints:

- `api_keys.key` is globally unique.
- `flags` is unique on `(project_id, environment, name)`; `config_values` on
  `(project_id, environment, key)`; `config_versions` on `(project_id, environment, version)`.
- `config_values.type` is checked against `('string','int','boolean','json')`.
- Indexes exist on project/environment lookups and on `(project_id, environment, is_published,
  version DESC)` for fast "latest published" queries.

**Environments are not a table.** Any string is a valid environment; one "exists" as soon as an
api_key/flag/config row uses it. The portal derives the list via a `UNION` across those tables
(`GET /portal/projects/:id/environments`).

## Configuration generation

`GET /sdk/config` (`sdkController.getConfig`) builds the SDK document like this:

1. Look up the latest `config_versions` row where `is_published = TRUE` for the key's
   `(project_id, environment)`.
2. If found, return `{ version, environment, features, config }` straight from that row's
   `snapshot`.
3. If **no** published version exists yet, fall back to the live `flags` + `config_values` tables,
   decode config values by type, and return them with `version: 0`.

This means live editing in the portal never leaks to apps — only snapshots created by publish /
promote / rollback are served (see [Versioning & releases](#versioning--releases)).

## Versioning & releases

The `flags` and `config_values` tables are **drafts**. Editing them records an audit entry but does
not change what the SDK serves. Releases are immutable snapshots in `config_versions`:

- **Publish** (`versionsService.publish`) — captures the current draft state of every flag/config
  value into a snapshot, assigns the next version number for that environment, and marks it
  published. Requires a release `note`.
- **Promote** — reads a published source version's snapshot, upserts it into the *target*
  environment's draft tables (additive: existing keys overwritten, keys absent from the snapshot
  left untouched), then publishes it there.
- **Rollback** — re‑applies an earlier published version's snapshot to the *same* environment's
  draft tables and publishes a new version pointing at the restored state. Refuses to roll back to
  the currently‑served version.
- **Draft status** (`getDraftStatus`) — compares live tables against the last published snapshot
  and returns the count of *effective* differences (toggling a flag on then off nets to 0).

Snapshot shape (the `_meta` block is used internally by promote/rollback and ignored by the SDK):

```json
{
  "features": { "dark_mode": false },
  "config":   { "welcome_text": "Hello", "max_items": 8 },
  "_meta":    { "config_types": { "welcome_text": "string", "max_items": "int" } }
}
```

## Audit logging

Every mutation — flag/config create/update/delete, project & API‑key creation, and every
publish/promote/rollback — calls `auditService.record`, writing a row to `audit_logs` with
`entity_type`, `action`, `old_value`/`new_value` (JSONB), and `user_name`. Because it's invoked
from the service layer (not controllers), the log is complete by construction. `GET
/portal/audit-logs` surfaces it, and the portal renders old/new diffs.

## Design rationale

### Why a single `/sdk/config` endpoint

The SDK makes **one** request and receives the entire document
(`{ version, environment, features, config }`) instead of querying each flag or value
individually. This is the most important backend decision:

- **One round trip** regardless of how many flags/values exist — fast, cheap, and simple to cache.
- **Atomic, consistent view** — the app never sees a half‑applied release where some flags updated
  and others didn't; a published snapshot is all‑or‑nothing.
- **Trivial client caching** — the SDK stores the raw JSON blob and serves everything from memory.
- **`version` as a cheap freshness signal** — clients can compare the served version against their
  cache to decide whether anything changed.

### Draft → publish

Decoupling editing from serving means developers can stage several changes, review the diff, and
release them together — with instant rollback — instead of every keystroke hitting production.

### No premature auth

The MVP leaves `/portal/*` unauthenticated but threads `userName` through every write, so the
audit trail is real. Adding authentication later is additive and doesn't touch the data model.
