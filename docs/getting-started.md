# Getting Started

## What is ControlKit?

ControlKit is a **remote feature‑management and remote‑configuration platform**. It has three
parts that work together:

- **Android SDK** (`controlkit-sdk`) — a small Kotlin library an app embeds. It fetches one JSON
  document from the backend, caches it locally, and exposes simple typed accessors
  (`isEnabled`, `getString`, `getInt`, …).
- **Backend** (`backend`) — a Node.js + Express + PostgreSQL service. It serves the SDK a single
  bundled config document and gives the portal CRUD + release endpoints.
- **Portal** (`portal`) — a React dashboard where developers manage feature flags, remote config
  values, releases, and audit history.

## What problem does it solve?

Shipping a change to an Android app normally means editing code, building a release, submitting
to the Play Store, waiting for review, and hoping users update. That loop is slow and
irreversible — a bad rollout can't be undone without another release.

ControlKit decouples **behavior** from **releases**:

- **Feature flags** turn functionality on or off remotely (`dark_mode`, `show_buy_button`, …).
- **Remote config** changes values remotely (`welcome_text`, `max_items`, a JSON theme, …).
- **Instant rollout & rollback** — publish a change and connected apps pick it up on their next
  refresh; roll back to any previous release just as quickly.
- **Kill‑switch safety** — disable a broken feature in seconds instead of days.
- **Per‑environment control** — keep `staging` and `production` independent, then promote a
  vetted release from one to the other.

## Architecture overview

```mermaid
flowchart LR
  subgraph Android app
    App[Your app code] -->|isEnabled / getString / …| SDK[ControlKit SDK]
    SDK <-->|raw JSON| Cache[(SharedPreferences cache)]
  end

  SDK -->|GET /sdk/config  (x-api-key)| Backend
  Portal[Developer Portal] -->|/portal/* CRUD + publish| Backend
  Backend <--> DB[(PostgreSQL)]
```

Data flows in one direction for the SDK and the other for the portal:

1. Developers edit flags/config in the **portal**. Edits are **drafts** — they are saved and
   audited but not yet visible to apps.
2. A developer **publishes**, which snapshots the current draft state into a new immutable
   version for that environment.
3. The **SDK** calls `GET /sdk/config` and receives the latest *published* snapshot as one
   bundled document, caches it, and serves values to the app instantly from memory.

Two design decisions define the system and are worth internalizing early:

- **One bundled endpoint.** The SDK makes a single request and gets everything
  (`{ version, environment, features, config }`) — no per‑flag round trips. See
  [Backend → Why a single `/sdk/config` endpoint](./backend.md#why-a-single-sdkconfig-endpoint).
- **Draft → publish releases.** Editing never affects live traffic; publishing does. See
  [Backend → Versioning & releases](./backend.md#versioning--releases).

For the internal mechanics of the SDK (cache load, network, parsing, background refresh,
StateFlow updates), see [Internal SDK Architecture](./sdk-architecture.md).

## Repository structure

The Git repository root is `sdk/`; the project itself lives in `sdk/controlkit/`.

```text
controlkit/
├── README.md                 # Project overview + end-to-end demo flow
├── Makefile                  # Dev commands: make up / down / migrate / seed / reset …
├── docs/                     # ← You are here (canonical documentation)
│
├── backend/                  # Node.js + Express + PostgreSQL API
│   ├── src/
│   │   ├── index.js          # Entry point (starts the HTTP server)
│   │   ├── app.js            # Express app factory (CORS, routes, error handler)
│   │   ├── routes/           # sdkRoutes (/sdk/*), portalRoutes (/portal/*)
│   │   ├── controllers/      # Thin HTTP handlers
│   │   ├── services/         # Business logic (projects, apiKeys, flags, config, versions, audit)
│   │   ├── middleware/       # apiKeyAuth, errorHandler, requestLogger
│   │   └── db/               # pool.js, migrate.js, seed.js
│   ├── migrations/           # 001_init.sql, 002_versions_publish.sql
│   └── .env.example
│
├── portal/                   # React + Vite + TypeScript dashboard
│   └── src/
│       ├── pages/            # Dashboard, Projects, Flags, Config, Versions, AuditLogs
│       ├── components/       # DataTable, Modal, PublishBar, EnvPicker, ProjectPicker
│       ├── api/              # client.ts (fetch wrapper), types.ts
│       └── state/            # AppContext (selected project / env / user)
│
└── android/                  # Two Gradle modules
    ├── controlkit-sdk/       # The Kotlin library apps integrate
    │   └── src/main/kotlin/com/controlkit/sdk/
    │       ├── ControlKit.kt         # Public API (object)
    │       ├── ControlKitConfig.kt   # ControlKitDefaults
    │       └── internal/             # Cache, parser, network, refreshers (see architecture doc)
    └── demo-app/             # Jetpack Compose app that exercises every public SDK API
```

Each component's own README has a focused quick‑start:
[backend](../backend/README.md), [portal](../portal/README.md), [android](../android/README.md).

## Next steps

- Run the whole stack locally → [Installation](./installation.md)
- Integrate the SDK into your own app → [SDK Integration Guide](./sdk-integration.md)
