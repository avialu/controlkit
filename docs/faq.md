# FAQ

## What happens when there is no internet?

The app keeps working. Reads are always served from memory, so they never block or fail. If a
refresh fails, the SDK keeps the last good config; on a cold start it loads the on‑disk cache, and
if there's no cache yet it falls back to your `init` defaults. See
[Internal SDK Architecture → Offline mode](./sdk-architecture.md#offline-mode).

## What if a key does not exist?

Reads never throw. A missing key resolves in this order: live config → `init` defaults → the
per‑call `defaultValue` ([`getJson`](./sdk-api-reference.md#getjson) returns `null` instead of
taking a default). Provide good defaults so missing keys degrade gracefully. See
[value resolution order](./sdk-api-reference.md#value-resolution-order).

## How often should `fetch()` run?

You usually don't call it on a schedule — the SDK refreshes itself (in‑process timer, default 15
min, plus a WorkManager job, default 30 min). Keep the 15‑minute default in production; shorter
intervals waste battery and can hit the `/sdk/config` rate limit (60 req/min per IP). Call
`fetch()` explicitly only for user‑initiated refreshes. See
[Best Practices → Refresh strategy](./best-practices.md#refresh-strategy).

## When should `refresh()` be called vs `fetch()`?

- Use [`refresh()`](./sdk-api-reference.md#refresh) for **fire‑and‑forget** updates where the UI
  reacts through [`configVersion`](./sdk-api-reference.md#configversion) — no coroutine, errors
  swallowed.
- Use [`fetch()`](./sdk-api-reference.md#fetch) when you need to **await** completion and handle
  failure (e.g. pull‑to‑refresh with a spinner and error message). It's a `suspend` function and
  re‑throws errors.

## How should API keys be managed?

Each key is bound to one project + one environment. Don't hard‑code them in committed source —
inject them at build time (the demo reads `local.properties` into `BuildConfig`). Generate and view
keys on the portal's [Projects screen](./portal.md#projects). Anyone with a key can read that
environment's published config, so treat them as configuration secrets, and use HTTPS in
production.

## Why doesn't my portal change show up in the app?

Almost always because it hasn't been **published**. Portal edits are drafts; the SDK only serves
published releases. Click **Publish**, then wait for the app's next refresh (or trigger one). See
[Portal → The publish bar](./portal.md#the-publish-bar).

## What's the difference between a feature flag and a config value?

Feature flags are booleans in the `features` map, read with
[`isEnabled`](./sdk-api-reference.md#isenabled) — use them as on/off gates. Config values are typed
entries (`string`/`int`/`boolean`/`json`) in the `config` map, read with `getString`/`getInt`/
`getBoolean`/`getJson`. They're stored and served separately.

## Can I use more than `production` and `staging`?

Yes. Environments are free‑form — a new one exists the moment you create an API key (or flag/config)
with that name on the [Projects screen](./portal.md#projects). The seed just happens to create
`production` and `staging`.

## Does the SDK work with Java?

Yes. The public API is `@JvmStatic`/`@JvmOverloads`, so it's idiomatic from Java. `fetch()` is a
`suspend` function (Kotlin‑friendly); from Java prefer `refresh()`. See
[Examples → Calling from Java](./examples.md#calling-from-java).

## Is there authentication on the portal / backend?

The SDK endpoint requires an API key. The portal/`/portal/*` endpoints are **unauthenticated** in
this MVP (a deliberate scope choice); every write records a `userName` for the audit log. Adding
real auth later is additive. See [Backend → Authentication](./backend.md#authentication).

## How do I roll back a bad release?

From the portal's [Versions screen](./portal.md#versions), pick an earlier release and **Rollback** —
it republishes that snapshot as a new version. Apps pick it up on their next refresh. Nothing is
deleted; the history stays intact.
