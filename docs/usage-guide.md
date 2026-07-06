# Usage Guide (How‑To)

Task‑oriented recipes that combine the portal and the SDK. Each recipe assumes the SDK is already
integrated ([SDK Integration Guide](./sdk-integration.md)) and the backend is running. For
complete, copy‑paste files see [Examples](./examples.md).

> **Remember the publish gate.** Portal edits are drafts. Nothing reaches the app until you click
> **Publish**. Every recipe below ends with a publish step.

## Enable a new feature

Gate new functionality behind a flag so you can turn it on remotely.

1. **Portal → Feature Flags** → **+ New flag** → name it `new_checkout` → save (start disabled).
2. Read it in the app:

   ```kotlin
   if (ControlKit.isEnabled("new_checkout", defaultValue = false)) {
       startNewCheckout()
   } else {
       startLegacyCheckout()
   }
   ```

3. Ship the app with the flag off. When you're ready, **Feature Flags** → toggle `new_checkout`
   on → **Publish**. Apps enable it on the next refresh — no store release.
4. If something breaks, toggle it off and **Publish** again, or **Rollback** from
   [Versions](./portal.md#versions).

## Remote configuration

Change a value without a release (numbers, strings, booleans, or JSON).

1. **Portal → Remote Config** → **+ New value** → key `max_items`, type `int`, value `10`.
2. Read it:

   ```kotlin
   val maxItems = ControlKit.getInt("max_items", defaultValue = 10)
   ```

3. Later, edit `max_items` to `20` → **Publish**. For structured config use the `json` type and
   [`getJson`](./sdk-api-reference.md#getjson).

## Change UI text

Treat user‑facing copy as remote config so you can fix typos or run campaigns instantly.

1. **Portal → Remote Config** → key `welcome_text`, type `string`, value `"Welcome back!"`.
2. Read it:

   ```kotlin
   val title = ControlKit.getString("welcome_text", defaultValue = "Welcome")
   ```

3. Edit the text anytime → **Publish**. In Compose, key the read on `configVersion` so the label
   updates live — see [Examples](./examples.md#reactive-reads-in-jetpack-compose).

## Dark mode flag

A flag that flips a whole‑app concern like theme must be read **above** your theme wrapper.

1. **Portal → Feature Flags** → `dark_mode` → toggle → **Publish**.
2. Read it at the top of your UI tree and drive your theme with it:

   ```kotlin
   @Composable
   fun App() {
       val version by ControlKit.configVersion.collectAsStateWithLifecycle()
       val darkMode = remember(version) { ControlKit.isEnabled("dark_mode", false) }

       MyTheme(darkTheme = darkMode) {
           // … app content …
       }
   }
   ```

## Refresh configuration

The SDK refreshes on its own (in‑process timer + WorkManager), but you can force it.

- **Fire‑and‑forget** (e.g. a button; UI updates via `configVersion`):

  ```kotlin
  refreshButton.setOnClickListener { ControlKit.refresh() }
  ```

- **Awaitable** (e.g. pull‑to‑refresh where you show a spinner and handle errors):

  ```kotlin
  viewModelScope.launch {
      isRefreshing = true
      try { ControlKit.fetch() } catch (t: Throwable) { showError(t) }
      finally { isRefreshing = false }
  }
  ```

See [`fetch`](./sdk-api-reference.md#fetch) vs [`refresh`](./sdk-api-reference.md#refresh) and
[Best Practices → Refresh strategy](./best-practices.md#refresh-strategy).

## Offline behavior

You don't need to write special offline code — the SDK is offline‑tolerant by design:

- Reads are always in‑memory and never block on the network.
- A failed `fetch()`/`refresh()` keeps the last good config; `fetch()` throws (so you *can* show an
  error), `refresh()` stays silent.
- On a cold start with no network, the SDK serves the on‑disk cache; if there's no cache yet, reads
  fall back to your `init` defaults.

To verify offline handling: enable airplane mode, relaunch the app, and confirm it still renders
using cached/default values. Provide complete `defaults` so a never‑online fresh install still
looks right — see [Best Practices → Always provide default values](./best-practices.md#always-provide-default-values).
