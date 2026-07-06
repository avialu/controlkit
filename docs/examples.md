# Examples

Complete, copy‑paste code samples. They assume the SDK module is on the classpath
([SDK Integration Guide](./sdk-integration.md)). For short task recipes, see the
[Usage Guide](./usage-guide.md).

- [Centralize your keys](#centralize-your-keys)
- [Application initialization](#application-initialization)
- [Reactive reads in Jetpack Compose](#reactive-reads-in-jetpack-compose)
- [ViewModel integration](#viewmodel-integration)
- [Pull‑to‑refresh with error handling](#pull-to-refresh-with-error-handling)
- [Structured (JSON) config](#structured-json-config)
- [Calling from Java](#calling-from-java)

## Centralize your keys

Define flag and config keys (and their defaults) in one place so they're not scattered as raw
strings across the codebase.

```kotlin
object ConfigKeys {
    // Feature flags
    const val DARK_MODE       = "dark_mode"
    const val NEW_CHECKOUT    = "new_checkout"
    const val SHOW_BUY_BUTTON = "show_buy_button"

    // Remote config
    const val WELCOME_TEXT = "welcome_text"
    const val MAX_ITEMS    = "max_items"
    const val THEME        = "theme"

    val DEFAULTS = ControlKitDefaults(
        features = mapOf(
            DARK_MODE       to false,
            NEW_CHECKOUT    to false,
            SHOW_BUY_BUTTON to true,
        ),
        config = mapOf(
            WELCOME_TEXT to "Welcome",
            MAX_ITEMS    to 10,
        ),
    )
}
```

## Application initialization

```kotlin
class MyApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        ControlKit.init(
            context     = this,
            apiKey      = BuildConfig.CONTROLKIT_API_KEY,
            environment = BuildConfig.CONTROLKIT_ENV,
            baseUrl     = BuildConfig.CONTROLKIT_BASE_URL,
            defaults    = ConfigKeys.DEFAULTS,
        )
    }
}
```

```xml
<!-- AndroidManifest.xml -->
<application android:name=".MyApplication" … >
```

## Reactive reads in Jetpack Compose

Observe [`configVersion`](./sdk-api-reference.md#configversion) and key each read on it. Whenever
the SDK gets new data — manual fetch or background poll — the reads re‑fire and the UI recomposes.

```kotlin
@Composable
fun HomeScreen() {
    val version by ControlKit.configVersion.collectAsStateWithLifecycle()

    val welcome     = remember(version) { ControlKit.getString(ConfigKeys.WELCOME_TEXT, "Welcome") }
    val maxItems    = remember(version) { ControlKit.getInt(ConfigKeys.MAX_ITEMS, 10) }
    val showBuy     = remember(version) { ControlKit.isEnabled(ConfigKeys.SHOW_BUY_BUTTON, true) }

    Column {
        Text(welcome, style = MaterialTheme.typography.headlineMedium)
        ProductList(limit = maxItems, showBuyButton = showBuy)
        Button(onClick = { ControlKit.refresh() }) { Text("Refresh") }
    }
}
```

Read whole‑app concerns (like theme) above your theme wrapper:

```kotlin
@Composable
fun App() {
    val version by ControlKit.configVersion.collectAsStateWithLifecycle()
    val darkMode = remember(version) { ControlKit.isEnabled(ConfigKeys.DARK_MODE, false) }
    MyTheme(darkTheme = darkMode) { HomeScreen() }
}
```

## ViewModel integration

For a non‑Compose (View‑based) UI, expose config through the ViewModel and refresh on demand.

```kotlin
class HomeViewModel : ViewModel() {

    data class UiState(
        val welcome: String = "Welcome",
        val maxItems: Int = 10,
        val darkMode: Boolean = false,
        val refreshing: Boolean = false,
        val error: String? = null,
    )

    private val _state = MutableStateFlow(readState())
    val state: StateFlow<UiState> = _state.asStateFlow()

    init {
        // Re-read whenever the SDK swaps its document (background poll or manual refresh).
        viewModelScope.launch {
            ControlKit.configVersion.collect { _state.value = readState(_state.value) }
        }
    }

    fun refresh() {
        viewModelScope.launch {
            _state.value = _state.value.copy(refreshing = true, error = null)
            try {
                ControlKit.fetch()
            } catch (t: Throwable) {
                _state.value = _state.value.copy(error = t.message)
            } finally {
                _state.value = _state.value.copy(refreshing = false)
            }
        }
    }

    private fun readState(prev: UiState = UiState()) = prev.copy(
        welcome  = ControlKit.getString(ConfigKeys.WELCOME_TEXT, "Welcome"),
        maxItems = ControlKit.getInt(ConfigKeys.MAX_ITEMS, 10),
        darkMode = ControlKit.isEnabled(ConfigKeys.DARK_MODE, false),
    )
}
```

## Pull-to-refresh with error handling

```kotlin
@Composable
fun RefreshableHome(vm: HomeViewModel = viewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    val pullState = rememberPullToRefreshState()

    if (pullState.isRefreshing) {
        LaunchedEffect(true) { vm.refresh() }
    }
    LaunchedEffect(state.refreshing) {
        if (!state.refreshing) pullState.endRefresh()
    }

    Box(Modifier.nestedScroll(pullState.nestedScrollConnection)) {
        // … content reading state.welcome, state.maxItems …
        state.error?.let { Text("Refresh failed: $it") }  // fetch() surfaced an error
        PullToRefreshContainer(state = pullState, modifier = Modifier.align(Alignment.TopCenter))
    }
}
```

## Structured (JSON) config

Store a `json`‑typed value in the portal (e.g. key `theme`, value
`{"primary":"#2563EB","radius":8}`) and read it with [`getJson`](./sdk-api-reference.md#getjson).

```kotlin
data class Theme(val primary: String, val radius: Int)

fun currentTheme(): Theme {
    val json = ControlKit.getJson(ConfigKeys.THEME)
    return Theme(
        primary = json?.optString("primary", "#2563EB") ?: "#2563EB",
        radius  = json?.optInt("radius", 8) ?: 8,
    )
}
```

`getJson` returns `null` when the key is missing or isn't object‑shaped — always provide fallbacks.

## Calling from Java

The public API is annotated with `@JvmStatic`/`@JvmOverloads`, so it's idiomatic from Java too.

```java
ControlKit.init(
    this,
    BuildConfig.CONTROLKIT_API_KEY,
    "production",
    BuildConfig.CONTROLKIT_BASE_URL
);

boolean darkMode = ControlKit.isEnabled("dark_mode", false);
String  welcome  = ControlKit.getString("welcome_text", "Welcome");
int     maxItems = ControlKit.getInt("max_items", 10);

ControlKit.refresh();
```

> The `defaults`, `refreshIntervalMillis`, `enablePersistentRefresh`, and
> `persistentRefreshMinutes` parameters have Kotlin defaults exposed to Java via `@JvmOverloads`,
> so several `init` overloads are available. `fetch()` is a `suspend` function — call it from Kotlin
> or bridge it with your coroutine‑interop of choice; from plain Java prefer `refresh()`.
