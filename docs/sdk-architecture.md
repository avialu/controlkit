# Internal SDK Architecture

This document explains how the Android SDK works under the hood. Everything here lives in
`com.controlkit.sdk.internal` and is **not** part of the public API — it can change without notice.
For the public surface, see the [SDK API Reference](./sdk-api-reference.md).

## Components

| Component | File | Responsibility |
|-----------|------|----------------|
| `ControlKit` | `ControlKit.kt` | Public facade. Holds in‑memory state, orchestrates the pieces below. |
| `ConfigDocument` | `internal/ConfigDocument.kt` | Immutable in‑memory model: `version`, `environment`, `features`, `config`, and the original `rawJson`. |
| `ConfigParser` | `internal/ConfigParser.kt` | Parses the `/sdk/config` JSON into a `ConfigDocument` using `org.json`. |
| `ConfigCache` | `internal/ConfigCache.kt` | Persists the raw JSON in `SharedPreferences` (one store per environment). |
| `NetworkClient` | `internal/NetworkClient.kt` | OkHttp client that calls `GET /sdk/config`. |
| `BackgroundRefresher` | `internal/BackgroundRefresher.kt` | In‑process coroutine timer for foreground polling. |
| `ConfigRefreshWorker` | `internal/ConfigRefreshWorker.kt` | WorkManager job that refreshes the cache even after the process is killed. |
| `PersistedInitConfig` | `internal/PersistedInitConfig.kt` | Stores `apiKey`/`baseUrl`/`environment` so the worker can run without an in‑memory `init`. |

State is held in two `MutableStateFlow`s inside `ControlKit`: `_document` (the current
`ConfigDocument`) and `_configVersion` (the public [`configVersion`](./sdk-api-reference.md#configversion)).

## Cache loading (init)

`init` is **cache‑first**: it loads persisted config synchronously before returning, so the first
read after a relaunch already sees real data. It also persists the init params and starts both
refreshers.

```mermaid
sequenceDiagram
    participant App as Application.onCreate
    participant CK as ControlKit
    participant Cache as ConfigCache (SharedPreferences)
    participant Persist as PersistedInitConfig
    participant BR as BackgroundRefresher
    participant WM as WorkManager

    App->>CK: init(context, apiKey, env, baseUrl, defaults, …)
    CK->>CK: validate apiKey / baseUrl (non-blank)
    CK->>Persist: save(apiKey, baseUrl, environment)
    CK->>Cache: load()
    alt cache hit
        Cache-->>CK: ConfigDocument
        CK->>CK: _document = doc ; _configVersion = doc.version
    else cache miss
        Cache-->>CK: null (reads fall back to defaults)
    end
    CK->>BR: start(refreshIntervalMillis)
    opt enablePersistentRefresh
        CK->>WM: schedule(persistentRefreshMinutes, min 15)
    end
    CK-->>App: returns (reads are now safe)
```

The cache stores the **raw JSON** the server returned (not a re‑serialized model), which keeps it
forward‑compatible with fields the server might add later. Each environment has its own store:
`SharedPreferences("controlkit_<environment>")`, key `raw_config_json`.

## Reading a value

Reads are pure in‑memory lookups — no I/O — so they're cheap to call from UI code.

```mermaid
sequenceDiagram
    participant UI
    participant CK as ControlKit
    UI->>CK: isEnabled("dark_mode", false)
    CK->>CK: _document.value.features["dark_mode"]
    alt present in live document
        CK-->>UI: value
    else fall back
        CK->>CK: defaults.features["dark_mode"]
        alt present in init defaults
            CK-->>UI: default from init
        else
            CK-->>UI: per-call defaultValue (false)
        end
    end
```

The same three‑step resolution applies to every getter — see
[value resolution order](./sdk-api-reference.md#value-resolution-order).

## HTTP request & JSON parsing (fetch)

`fetch()` (and the fire‑and‑forget `refresh()`) call the same internal path.

```mermaid
sequenceDiagram
    participant Caller
    participant CK as ControlKit
    participant Net as NetworkClient (OkHttp)
    participant Backend
    participant Parser as ConfigParser
    participant Cache as ConfigCache

    Caller->>CK: fetch()
    CK->>Net: fetchConfig()
    Net->>Backend: GET /sdk/config?environment (x-api-key header)
    alt HTTP 200
        Backend-->>Net: JSON body
        Net->>Parser: parse(body)
        Parser-->>Net: ConfigDocument
        Net-->>CK: ConfigDocument
        CK->>CK: _document = doc ; bump _configVersion
        CK->>Cache: save(rawJson)
        CK-->>Caller: success
    else network / non-2xx / empty body
        Backend-->>Net: error
        Net-->>CK: throw IOException
        CK-->>Caller: re-throw (fetch) / swallow (refresh)
    end
```

Details worth knowing:

- **Request.** `GET {baseUrl}/sdk/config?environment=<env>` with headers `x-api-key: <key>` and
  `Accept: application/json`. Timeouts: 10 s connect, 15 s read.
- **Parsing.** `ConfigParser` reads `version`, `environment`, the `features` object (each value
  coerced to `Boolean`), and the `config` object (values kept as raw JSON types — `Boolean`,
  `Number`, `String`, `JSONObject`, `JSONArray` — so the typed getters can coerce on demand).
- **On success**, the in‑memory `_document` is replaced, `_configVersion` is updated (server
  version if `> 0`, else a local tick), and the cache is overwritten.
- **On failure**, nothing is mutated — the previous document and cache remain. `fetch()`
  re‑throws; `refresh()` swallows.

## Background refresh (two layers)

The SDK refreshes on two independent schedules so config stays fresh both while the app is running
and after it has been killed.

```mermaid
flowchart TB
    subgraph inproc["In-process (app alive)"]
      BR["BackgroundRefresher<br/>coroutine timer"] -->|every refreshIntervalMillis| F1[ControlKit.fetch]
    end
    subgraph persistent["Persistent (survives process death)"]
      WM["WorkManager<br/>PeriodicWorkRequest"] -->|every persistentRefreshMinutes ≥ 15| W[ConfigRefreshWorker]
      W --> PIC[PersistedInitConfig.load]
      PIC --> NET[NetworkClient.fetchConfig]
      NET --> C[ConfigCache.save]
    end
```

- **`BackgroundRefresher`** — a coroutine `while (isActive) { delay(interval); refresh() }` loop.
  Default interval 15 min; the demo overrides it to 5 s. `refreshIntervalMillis = 0` disables it.
  It updates the live in‑memory document, so a running UI sees changes.
- **`ConfigRefreshWorker`** — a WorkManager `CoroutineWorker` scheduled as unique periodic work
  (`controlkit_refresh`, `ExistingPeriodicWorkPolicy.UPDATE`) with a `NetworkType.CONNECTED`
  constraint. Because the app's process may be dead, it can't read the in‑memory `ControlKit`
  state — instead it loads `PersistedInitConfig` from `SharedPreferences`, fetches, and writes the
  **cache**. The next app launch then loads that fresh cache synchronously during `init`.
  WorkManager enforces a 15‑minute minimum, so `persistentRefreshMinutes` is clamped up to 15.
  On failure the worker returns `Result.retry()` (exponential backoff).

## Offline mode

ControlKit is designed to keep working with no network:

- **Reads never hit the network** — they're in‑memory lookups, so the UI is never blocked on I/O.
- On a failed fetch, the last good document and cache are preserved, so the app keeps serving the
  most recent config it ever saw.
- On a **cold start while offline**, `init` loads whatever is in the cache. If there's no cache yet
  (fresh install, never been online), reads fall back to the `init` `defaults`, then the per‑call
  default. This is why providing complete `defaults` matters.
- The worker's `CONNECTED` constraint means WorkManager only wakes it when a network is available,
  avoiding pointless failed attempts.

## StateFlow updates (reactive UI)

Every time the in‑memory document changes — from a manual fetch, a `refresh()`, or the in‑process
timer — `ControlKit` updates `_configVersion`, and its public projection
[`configVersion: StateFlow<Int>`](./sdk-api-reference.md#configversion) emits.

```mermaid
sequenceDiagram
    participant BR as BackgroundRefresher
    participant CK as ControlKit
    participant Flow as configVersion (StateFlow)
    participant UI as Compose UI

    UI->>Flow: collectAsStateWithLifecycle()
    BR->>CK: fetch() (timer fires)
    CK->>CK: _document = newDoc
    CK->>Flow: emit(newVersion)
    Flow-->>UI: version changes
    UI->>CK: remember(version){ getString(...) } re-reads
    UI->>UI: recompose with fresh values
```

This is why the recommended Compose pattern keys reads on `version`
(`remember(version) { ControlKit.getString(...) }`): a background refresh transparently updates the
screen without any manual wiring. See
[Examples → Reactive reads in Compose](./examples.md#reactive-reads-in-jetpack-compose).

## Threading model

- `fetch()` performs network I/O on `Dispatchers.IO` (via `NetworkClient.withContext(IO)`).
- `refresh()` launches on an internal `SupervisorJob() + Dispatchers.IO` scope.
- Reads are synchronous and thread‑safe (backed by `StateFlow` values).
- `init` does one synchronous `SharedPreferences` read (the cache load); everything else is
  scheduled asynchronously.
