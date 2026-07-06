# Best Practices

Recommendations for using ControlKit in a real Android app.

## Centralize flag names

Referencing raw string keys throughout the codebase invites typos (a mistyped key silently falls
back to its default) and makes renames painful. Put every key in one object, alongside its
defaults, and reference the constants everywhere.

```kotlin
object ConfigKeys {
    const val DARK_MODE    = "dark_mode"
    const val WELCOME_TEXT = "welcome_text"
    val DEFAULTS = ControlKitDefaults(
        features = mapOf(DARK_MODE to false),
        config   = mapOf(WELCOME_TEXT to "Welcome"),
    )
}
```

See [Examples → Centralize your keys](./examples.md#centralize-your-keys). Keep this list in sync
with the keys you create in the portal.

## Always provide default values

Every read has two layers of defaults — the `init` `defaults` map and the per‑call `defaultValue`.
Use both:

- Pass a complete `ControlKitDefaults` to `init` so a **fresh, offline install** (no cache yet)
  still renders correctly.
- Pass a sensible per‑call `defaultValue` at each call site as a last‑resort safety net.
- Choose defaults that represent the **safe / off** state, so a missing or failed config degrades
  gracefully rather than enabling something half‑built.

## Refresh strategy

- **Rely on the built‑in refreshers** for background freshness — the in‑process timer (default 15
  min) while the app runs and WorkManager (default 30 min, min 15) across process death. Don't roll
  your own polling loop.
- Keep `refreshIntervalMillis` at the 15‑minute default in production. Very short intervals (like
  the demo's 5 s) waste battery and hit the `/sdk/config` rate limit (60 req/min per IP).
- Use [`fetch()`](./sdk-api-reference.md#fetch) when you need to **await** the result and react to
  failure (pull‑to‑refresh); use [`refresh()`](./sdk-api-reference.md#refresh) for fire‑and‑forget
  where the UI updates itself via [`configVersion`](./sdk-api-reference.md#configversion).
- Consider a `refresh()` on app foreground (e.g. a `LifecycleObserver` on `ON_START`) so returning
  users get current config promptly.

## Error handling

- Reads never throw, so they need no error handling.
- `fetch()` **re‑throws** network errors — always wrap it in `try/catch` or `runCatching`. A
  failure is not fatal: the last good config stays in effect.
- Don't block the UI on a fetch. Show cached/default values immediately and let a refresh update
  them.
- `refresh()` swallows errors by design; use it only when you don't need to know the outcome.

## Naming conventions

- Use `snake_case`, descriptive keys: `show_promo_banner`, `max_items`, `checkout_theme`.
- Prefix or group related keys (`checkout_*`) so they're easy to find in the portal.
- Name flags for the **capability**, not the implementation (`new_checkout`, not `use_stripe_v2`).
- Feature flags are booleans in the `features` map (read with `isEnabled`); everything else is a
  typed value in the `config` map. Don't encode a flag as a `boolean` config value — keep the two
  spaces distinct (see [`getBoolean` vs `isEnabled`](./sdk-api-reference.md#getboolean)).

## Environment management

- Keep at least `staging` and `production` separate. Point each build variant at the matching
  environment and API key (sourced from `BuildConfig`, not hard‑coded).
- Validate a change in `staging`, then **Promote** that exact release to `production` from the
  [Versions screen](./portal.md#versions) rather than re‑editing by hand — promotion copies the
  vetted snapshot verbatim.
- Use meaningful **release notes** on every publish; they become your deployment history in the
  audit log and the Versions list.
- Treat **Rollback** as your safety net: if a release misbehaves, restore the previous version in
  seconds instead of scrambling to re‑edit.

## Security

- Never commit API keys. Inject them at build time (the demo uses `local.properties` →
  `BuildConfig`).
- Use **HTTPS** for `baseUrl` in production; only local development against the emulator needs
  cleartext HTTP.
- Remember that anything in the config document ships to the client — don't put secrets in flags or
  config values.
