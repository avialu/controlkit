# Installation

This guide sets up the full ControlKit stack locally: PostgreSQL, the backend API, the portal,
the Android SDK, and the demo app.

## Prerequisites

| Tool | Version | Used by |
|------|---------|---------|
| Node.js | ≥ 18 | backend, portal |
| PostgreSQL | 14+ | backend |
| Android Studio | Hedgehog (2023.1) or newer | android |
| JDK | 17 | android (Gradle `jvmTarget = 17`) |

## Fast path: the Makefile

From the repository root (`sdk/`) or from `controlkit/`, the `Makefile` wraps the common flow:

```bash
make install    # npm install in backend/ and portal/
make migrate    # apply SQL migrations
make seed       # seed demo project + API keys + flags/config (prints API keys)
make up         # start Postgres + backend + portal (each in a new Terminal window)
make status     # show what's listening on :5432 / :4000 / :5173
make down       # stop backend, portal, and Postgres
make reset      # drop DB, recreate, migrate, seed
make psql       # open psql against the controlkit database
```

`make up`/`down` are macOS‑oriented (they use `osascript` and Homebrew's `postgresql@14`). On
other platforms, use the per‑component steps below.

---

## 1. Database setup

ControlKit uses a single PostgreSQL database named `controlkit`.

```bash
createdb controlkit
```

Connection details are provided to the backend through `DATABASE_URL` (see
[Environment variables](#environment-variables)). Common values:

- **Homebrew `postgresql@14` on macOS** (your macOS user, no password):
  `postgres://YOUR_MAC_USERNAME@localhost:5432/controlkit`
- **Docker / Linux default** (`postgres` superuser with a password):
  `postgres://postgres:postgres@localhost:5432/controlkit`

The schema is applied by migrations (next step); you don't create tables by hand.

## 2. Backend setup

```bash
cd controlkit/backend
cp .env.example .env          # then edit DATABASE_URL for your machine
npm install
npm run migrate               # applies migrations/*.sql in order
npm run seed                  # creates the demo project; PRINTS the API keys — save them
npm run dev                   # start with nodemon (auto-restart); or `npm start`
```

The server listens on `http://localhost:4000` by default. Verify with:

```bash
curl -s http://localhost:4000/health   # → {"ok":true}
```

`npm run seed` creates a **Demo Project** with `production` and `staging` environments, four
feature flags, four config values, and an auto‑published initial release for each environment. It
prints one API key per environment and the project ID — copy the `production` key for the Android
demo.

> **Migrations & seeding are idempotent.** Re‑running `migrate` uses `IF NOT EXISTS`; `seed`
> skips rows that already exist. Use `make reset` for a clean slate.

## 3. Portal setup

```bash
cd controlkit/portal
cp .env.example .env          # VITE_API_URL defaults to http://localhost:4000
npm install
npm run dev                   # Vite dev server on http://localhost:5173
```

Open `http://localhost:5173`. The portal talks to the backend at `VITE_API_URL`; the backend must
allow that origin via `CORS_ORIGIN` (defaults to `http://localhost:5173`).

## 4. Android SDK & demo‑app setup

The `android/` project contains two Gradle modules: the `controlkit-sdk` library and the
`demo-app` that consumes it.

```bash
cd controlkit/android
cp local.properties.example local.properties
```

Edit `local.properties` (this file is gitignored — secrets never get committed):

```properties
sdk.dir=/Users/you/Library/Android/sdk
controlkit.apiKey=ck_…            # the production key printed by `npm run seed`
controlkit.baseUrl=http://10.0.2.2:4000
controlkit.env=production
```

- `10.0.2.2` is the Android **emulator's** alias for your host machine (where the backend runs).
  On a **physical device**, use your machine's LAN IP (e.g. `http://192.168.1.20:4000`) and make
  sure both are on the same network.
- `demo-app/build.gradle.kts` reads these three values from `local.properties` and exposes them as
  `BuildConfig.CONTROLKIT_API_KEY`, `BuildConfig.CONTROLKIT_BASE_URL`, and
  `BuildConfig.CONTROLKIT_ENV`.

Open the `android/` folder in Android Studio, let Gradle sync, then **Run** the `demo-app`
configuration on an emulator or device.

> **Cleartext HTTP:** the demo talks to `http://10.0.2.2:4000`, so `demo-app` sets
> `android:usesCleartextTraffic="true"`. Production apps should use HTTPS and omit this — see
> [SDK Integration Guide → Base URL configuration](./sdk-integration.md#6-base-url-configuration).

To integrate the SDK into your **own** app rather than run the demo, follow the
[SDK Integration Guide](./sdk-integration.md).

## Environment variables

### Backend (`backend/.env`)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | Yes | — | PostgreSQL connection string. The backend exits on startup if this is unset. |
| `PORT` | No | `4000` | HTTP port the API listens on. |
| `CORS_ORIGIN` | No | `*` | Comma‑separated list of allowed portal origins. `.env.example` sets `http://localhost:5173`. |

### Portal (`portal/.env`)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `VITE_API_URL` | No | `http://localhost:4000` | Base URL of the backend the portal calls. |

### Android (`android/local.properties`)

| Property | Required | Default | Description |
|----------|----------|---------|-------------|
| `sdk.dir` | Yes | — | Path to your Android SDK installation. |
| `controlkit.apiKey` | Yes | `ck_REPLACE_ME` | API key from `npm run seed`. |
| `controlkit.baseUrl` | Yes | `http://10.0.2.2:4000` | Backend base URL as reachable from the device/emulator. |
| `controlkit.env` | Yes | `production` | Environment the API key belongs to. |

These are **demo‑app** conventions. In your own app you can source the same three values however
you prefer (BuildConfig, resources, DI) — see the
[SDK Integration Guide](./sdk-integration.md#5-api-key-configuration).

## Verifying the full stack

1. `curl http://localhost:4000/health` returns `{"ok":true}`.
2. The portal at `:5173` shows the **Demo Project** with flags and config.
3. The demo app launches and its footer shows `Config vN` with `N ≥ 1`.
4. Toggle a flag in the portal → **Publish** → the demo updates within a few seconds. If it does,
   everything is wired correctly. If not, see [Troubleshooting](./troubleshooting.md).
