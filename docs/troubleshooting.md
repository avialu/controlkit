# Troubleshooting

Common problems and how to fix them. If your change simply isn't appearing, first confirm you
**published** it (portal edits are drafts) — see the [FAQ](./faq.md#why-doesnt-my-portal-change-show-up-in-the-app).

## Wrong API key

**Symptoms:** the SDK never updates; `fetch()` throws an `IOException` mentioning
`HTTP 401`. Backend logs show `Invalid API key`.

**Cause / fix:**

- The key doesn't exist in the database. Re‑copy it from `npm run seed` output or the portal's
  [Projects screen](./portal.md#projects), and make sure there's no whitespace/truncation.
- If you reseeded or reset the database, old keys are gone — grab the new ones.
- Verify the key is actually reaching the request (`x-api-key` header). You can test directly:

  ```bash
  curl -s http://localhost:4000/sdk/config -H "x-api-key: ck_YOUR_KEY" | jq
  ```

## Wrong environment

**Symptoms:** `fetch()` throws `HTTP 403`; backend returns `API key not valid for requested
environment`.

**Cause / fix:** the `environment` you passed to `ControlKit.init` (sent as `?environment=`)
doesn't match the environment the API key was minted for. Use the key for that environment, or pass
the matching `environment` string. Check which env a key belongs to on the Projects screen.

## Backend unavailable

**Symptoms:** `fetch()` throws (connection refused / timeout); the app keeps showing cached or
default values.

**Cause / fix:**

- Confirm the backend is running: `curl http://localhost:4000/health` → `{"ok":true}`. Start it
  with `npm run dev` (or `make up`).
- Confirm the port matches your `baseUrl`/`PORT`.
- This is expected to be non‑fatal — the SDK deliberately keeps serving the last good config. Only
  the *freshness* is affected.

## Emulator networking (`10.0.2.2`)

**Symptoms:** works in a browser on your laptop but the emulator can't reach the backend.

**Cause / fix:**

- From the **emulator**, your host machine is `10.0.2.2`, not `localhost` (localhost is the
  emulator itself). Use `controlkit.baseUrl=http://10.0.2.2:4000`.
- On a **physical device**, use your machine's LAN IP (e.g. `http://192.168.1.20:4000`) and ensure
  both are on the same Wi‑Fi.
- Cleartext HTTP is blocked by default — the demo sets `android:usesCleartextTraffic="true"`. If
  you copied the SDK into your own app over HTTP, enable cleartext for development (see
  [SDK Integration Guide](./sdk-integration.md#2-androidmanifest-changes)).

## Empty configuration

**Symptoms:** the SDK returns only defaults; `version()` is `0`; the debug JSON is nearly empty.

**Cause / fix:**

- **Nothing published yet.** `GET /sdk/config` serves the latest *published* snapshot. If a project
  has no published version, it returns `version: 0` and falls back to live tables; if those are
  also empty, you get nothing. Publish a release in the portal.
- **Reseeded DB, stale selection.** After a reset, the portal auto‑selects a valid project, but a
  hard‑coded key/env in the app may point at data that no longer matches. Re‑align keys/env.
- Confirm you're looking at the right (project, environment) — flags/config are per‑environment.

## CORS errors in the portal

**Symptoms:** the portal shows network errors in the browser console mentioning CORS.

**Cause / fix:** the backend's `CORS_ORIGIN` must include the portal's origin (default
`http://localhost:5173`). Update `backend/.env` and restart the backend. Also confirm
`VITE_API_URL` points at the backend.

## Cache problems

**Symptoms:** you suspect the app is showing stale config, or you want a clean slate during
testing.

**Cause / fix:**

- The SDK caches the raw JSON per environment in `SharedPreferences("controlkit_<env>")`. It's
  overwritten on every successful fetch, so stale data resolves after one good refresh.
- [`reset()`](./sdk-api-reference.md#reset) stops refreshers and clears the persisted init params
  but **does not** clear the config cache. To wipe cached config in testing, clear the app's
  storage (or uninstall) — or call the internal cache's `clear()` if you're working inside the SDK.
- If reads seem frozen in a Compose screen, make sure you're observing
  [`configVersion`](./sdk-api-reference.md#configversion) and keying reads on it; otherwise the UI
  won't recompose when new data arrives.

## Gradle sync fails on Android Studio

**Symptoms:** the `android/` project won't sync.

**Cause / fix:** an older Android Studio may not support the pinned AGP/Kotlin/Compose versions.
Update Android Studio, or bump the versions in `android/build.gradle.kts`. The project targets AGP
8.5.2 / Kotlin 1.9.24 / Compose Compiler 1.5.14 / compileSdk 34, JDK 17.

## Still stuck?

- Inspect the live document in the demo's **Debug** screen (raw JSON + version).
- Check backend logs (morgan request logs + `[error]` lines).
- Query the database directly with `make psql`.
