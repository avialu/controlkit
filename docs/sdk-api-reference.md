# SDK API Reference

The entire public surface of the SDK is the `ControlKit` object plus the `ControlKitDefaults`
data class, both in package `com.controlkit.sdk`. Everything under `com.controlkit.sdk.internal`
is private implementation and covered in [Internal SDK Architecture](./sdk-architecture.md).

- [`ControlKitDefaults`](#controlkitdefaults)
- [`init`](#init)
- [`fetch`](#fetch)
- [`refresh`](#refresh)
- [`isEnabled`](#isenabled)
- [`getString`](#getstring)
- [`getInt`](#getint)
- [`getBoolean`](#getboolean)
- [`getJson`](#getjson)
- [`version`](#version)
- [`rawJson`](#rawjson)
- [`configVersion`](#configversion) (reactive updates)
- [`reset`](#reset)

## Value resolution order

Every read accessor resolves a key in the same order and **never throws** for a missing key:

1. The latest in‑memory config document (from the last successful fetch or the loaded cache).
2. The `defaults` passed to [`init`](#init).
3. The per‑call `defaultValue` argument (except [`getJson`](#getjson), which returns `null`).

Before `init` has been called, accessors skip step 1 and read straight from step 2/3.

---

## `ControlKitDefaults`

```kotlin
data class ControlKitDefaults(
    val features: Map<String, Boolean> = emptyMap(),
    val config: Map<String, Any?> = emptyMap(),
)
```

**Purpose.** Seed values used before the first network response and before any cache exists (fresh
install, offline). Passed to [`init`](#init) via its `defaults` parameter.

| Field | Type | Description |
|-------|------|-------------|
| `features` | `Map<String, Boolean>` | Fallback values for [`isEnabled`](#isenabled). |
| `config` | `Map<String, Any?>` | Fallback values for `getString`/`getInt`/`getBoolean`/`getJson`. Store values in their natural Kotlin type (`String`, `Int`, `Boolean`, or a JSON string). |

**Example.**

```kotlin
val defaults = ControlKitDefaults(
    features = mapOf("dark_mode" to false, "show_buy_button" to true),
    config   = mapOf("welcome_text" to "Welcome", "max_items" to 10),
)
```

---

## `init`

```kotlin
@JvmStatic
@JvmOverloads
fun init(
    context: Context,
    apiKey: String,
    environment: String = "production",
    baseUrl: String,
    defaults: ControlKitDefaults = ControlKitDefaults(),
    refreshIntervalMillis: Long = DEFAULT_REFRESH_INTERVAL_MS,   // 15 minutes
    enablePersistentRefresh: Boolean = true,
    persistentRefreshMinutes: Long = 30,
)
```

**Purpose.** Initialize the SDK. Loads the local cache synchronously, then starts background
refreshing. Call it **once**, as early as possible (typically `Application.onCreate`).

**Parameters.**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `context` | `Context` | — | Any context; only the application context is retained. |
| `apiKey` | `String` | — | API key for the target project/environment. Must not be blank. |
| `environment` | `String` | `"production"` | Must match the environment the key was minted for. |
| `baseUrl` | `String` | — | Backend root, e.g. `https://config.example.com` or `http://10.0.2.2:4000`. Must not be blank. |
| `defaults` | `ControlKitDefaults` | empty | Fallback values (see above). |
| `refreshIntervalMillis` | `Long` | `900_000` (15 min) | In‑process poll interval while the app is alive. Pass `0` to disable in‑process polling. |
| `enablePersistentRefresh` | `Boolean` | `true` | Whether to schedule the WorkManager job that survives process death. |
| `persistentRefreshMinutes` | `Long` | `30` | WorkManager interval; clamped up to WorkManager's 15‑minute minimum. |

**Returns.** `Unit`.

**Behavior notes.**

- **Idempotent.** After a successful `init`, further calls are no‑ops until [`reset`](#reset) is
  called. Requires non‑blank `apiKey` and `baseUrl` (throws `IllegalArgumentException` otherwise).
- Persists `apiKey`/`baseUrl`/`environment` so the background worker can refresh after the process
  is killed. No user data is stored.

**Example.**

```kotlin
ControlKit.init(
    context     = this,
    apiKey      = BuildConfig.CONTROLKIT_API_KEY,
    environment = "production",
    baseUrl     = "https://config.example.com",
    defaults    = ControlKitDefaults(config = mapOf("welcome_text" to "Welcome")),
)
```

**Best practices.**

- Initialize in `Application.onCreate`, not an Activity, so reads work app‑wide from the first
  frame.
- Keep the default `refreshIntervalMillis` (15 min) for production; only shorten it for demos.
- Always pass `defaults` for every key your UI reads.

---

## `fetch`

```kotlin
suspend fun fetch()
```

**Purpose.** Force an immediate fetch from the backend and update the in‑memory document + cache
on success.

**Parameters.** None.

**Returns.** `Unit`. Suspends until the request completes.

**Throws.** Re‑throws the underlying error (e.g. `IOException`, or an `IllegalStateException` if
called before `init`). On failure the previous in‑memory document and cache are left intact, so the
app keeps working with the last good config.

**Example.**

```kotlin
viewModelScope.launch {
    try {
        ControlKit.fetch()
    } catch (t: Throwable) {
        Log.w("MyApp", "Config refresh failed; using cached values", t)
    }
}
```

**Best practices.**

- Use `fetch()` when you want to *know* whether the refresh succeeded (e.g. a pull‑to‑refresh
  spinner or an error message). Use [`refresh`](#refresh) for fire‑and‑forget.
- Always wrap it in `try/catch` (or `runCatching`) — network calls fail.

---

## `refresh`

```kotlin
@JvmStatic
fun refresh()
```

**Purpose.** Fire‑and‑forget refresh. Launches a fetch on an internal IO scope and **swallows**
errors; cached values stay in effect on failure.

**Parameters.** None. **Returns.** `Unit` (returns immediately).

**Throws.** `IllegalStateException` only if called before `init`.

**Example.**

```kotlin
// From a button click handler — no coroutine scope needed:
button.setOnClickListener { ControlKit.refresh() }
```

**Best practices.** Prefer `refresh()` for UI that reacts via [`configVersion`](#configversion):
you don't need to await the result because the UI updates itself when new data lands.

---

## `isEnabled`

```kotlin
@JvmStatic
@JvmOverloads
fun isEnabled(key: String, defaultValue: Boolean = false): Boolean
```

**Purpose.** Read a **feature flag**.

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `key` | `String` | — | Flag name, e.g. `"dark_mode"`. |
| `defaultValue` | `Boolean` | `false` | Returned only if the key is absent from both live config and `init` defaults. |

**Returns.** `Boolean`, resolved via the [value resolution order](#value-resolution-order).

**Example.**

```kotlin
if (ControlKit.isEnabled("show_buy_button", defaultValue = true)) {
    showBuyButton()
}
```

---

## `getString`

```kotlin
@JvmStatic
fun getString(key: String, defaultValue: String): String
```

**Purpose.** Read a remote‑config value as a string. Any present value is coerced with
`toString()`.

| Parameter | Type | Description |
|-----------|------|-------------|
| `key` | `String` | Config key, e.g. `"welcome_text"`. |
| `defaultValue` | `String` | Returned if the key is absent. |

**Returns.** `String`.

**Example.** `val title = ControlKit.getString("welcome_text", "Welcome")`

---

## `getInt`

```kotlin
@JvmStatic
fun getInt(key: String, defaultValue: Int): Int
```

**Purpose.** Read a remote‑config value as an int. Coerces from `Number` or a numeric `String`;
falls back to `defaultValue` if the value is missing or non‑numeric.

**Returns.** `Int`.

**Example.** `val max = ControlKit.getInt("max_items", 10)`

---

## `getBoolean`

```kotlin
@JvmStatic
fun getBoolean(key: String, defaultValue: Boolean): Boolean
```

**Purpose.** Read a remote‑config **value** (config, not a feature flag) as a boolean. Accepts a
real `Boolean`, the strings `"true"`/`"false"` (case‑insensitive), or a `Number` (non‑zero → true).

**Returns.** `Boolean`.

> **`getBoolean` vs `isEnabled`.** `isEnabled` reads the `features` map (feature flags);
> `getBoolean` reads the `config` map (remote‑config values). Use `isEnabled` for on/off feature
> gates and `getBoolean` for boolean configuration values.

**Example.** `val compact = ControlKit.getBoolean("compact_layout", false)`

---

## `getJson`

```kotlin
@JvmStatic
fun getJson(key: String): JSONObject?
```

**Purpose.** Read a structured (`json`‑typed) config value as an `org.json.JSONObject`.

**Returns.** `JSONObject`, or `null` if the key is missing or not object‑shaped. **Note:** unlike
the other getters, there is no `defaultValue` parameter — handle `null` explicitly.

**Example.**

```kotlin
val theme = ControlKit.getJson("theme")
val primary = theme?.optString("primary", "#2563EB") ?: "#2563EB"
```

---

## `version`

```kotlin
@JvmStatic
fun version(): Int
```

**Purpose.** The version number of the currently held config document (the published version the
backend served). `0` means nothing has loaded yet, or the backend has no published version for
this environment.

**Returns.** `Int`.

**Example.** `Log.d("MyApp", "ControlKit config v${ControlKit.version()}")`

---

## `rawJson`

```kotlin
@JvmStatic
fun rawJson(): JSONObject
```

**Purpose.** The entire current config document as JSON (`{ version, environment, features,
config }`). Handy for debug screens and diagnostics.

**Returns.** `JSONObject` (`{}` before any data loads).

**Example.** `debugTextView.text = ControlKit.rawJson().toString(2)`

---

## `configVersion`

```kotlin
val configVersion: StateFlow<Int>
```

**Purpose.** A `StateFlow` that emits every time the in‑memory document changes — whether from a
manual [`fetch`](#fetch)/[`refresh`](#refresh) **or** a background poll. This is how a reactive UI
knows to re‑read values. It carries the server version when present, otherwise a locally
incrementing tick.

**Example (Jetpack Compose).**

```kotlin
val version by ControlKit.configVersion.collectAsStateWithLifecycle()
val welcome = remember(version) { ControlKit.getString("welcome_text", "Welcome") }
```

Because `welcome` is keyed on `version`, it re‑reads automatically whenever the SDK gets new data.
See [Examples → Reactive reads in Compose](./examples.md#reactive-reads-in-jetpack-compose).

---

## `reset`

```kotlin
@JvmStatic
fun reset()
```

**Purpose.** Stop the in‑process refresher, cancel the WorkManager job, clear the persisted `init`
params, and forget in‑memory state. Primarily a test / re‑init helper — call it before re‑running
`init` with different parameters.

**Returns.** `Unit`.

> **The on‑disk config cache is NOT cleared** by `reset`; a later `init` for the same environment
> will reload it. This is intentional so re‑init stays cache‑first.

**Example.**

```kotlin
ControlKit.reset()
ControlKit.init(context = app, apiKey = newKey, environment = "staging", baseUrl = url)
```

---

## Quick reference

| Member | Kind | Returns | Reads from | Throws on missing key? |
|--------|------|---------|------------|------------------------|
| `init` | function | `Unit` | — | — |
| `fetch` | suspend fun | `Unit` | network | re‑throws network errors |
| `refresh` | function | `Unit` | network | no (errors swallowed) |
| `isEnabled` | function | `Boolean` | `features` | no |
| `getString` | function | `String` | `config` | no |
| `getInt` | function | `Int` | `config` | no |
| `getBoolean` | function | `Boolean` | `config` | no |
| `getJson` | function | `JSONObject?` | `config` | no (returns `null`) |
| `version` | function | `Int` | in‑memory doc | no |
| `rawJson` | function | `JSONObject` | in‑memory doc | no |
| `configVersion` | `StateFlow<Int>` | `Int` | in‑memory doc | — |
| `reset` | function | `Unit` | — | — |
