package io.dolphin.runtime

import android.content.Context
import android.util.Log
import java.io.File
import java.io.InputStream

private const val TAG = "DolphinRuntime"

/**
 * 🌊 Dolphin Native Runtime
 *
 * Entry point for the Dolphin Binary Platform on Android.
 * Loads a .dolp bundle and renders native Android Views.
 *
 * Usage:
 *   val runtime = DolphinRuntime(context)
 *   runtime.loadFromFile(File(filesDir, "app.dolp"))
 *   setContentView(runtime.buildScreen("Home"))
 *
 * No WebView. No JavaScript. Pure binary → Native Views.
 */
class DolphinRuntime(private val context: Context) {

    private val parser      = BinaryParser()
    private val viewFactory = ViewFactory(context)
    private var bundle      : DolphinBundle? = null
    private var hotPatch    : HotPatchClient? = null

    init {
        // Register built-in UI plugins
        io.dolphin.runtime.plugin.DolphinPluginRegistry.register(io.dolphin.runtime.plugin.VideoPlayerPlugin())
        io.dolphin.runtime.plugin.DolphinPluginRegistry.register(io.dolphin.runtime.plugin.CustomRatingBarPlugin())

        // Register built-in action handlers (Flutter MethodChannel equivalent)
        io.dolphin.runtime.plugin.DolphinActionRegistry.register(io.dolphin.runtime.plugin.DolphinToastActionHandler())
        io.dolphin.runtime.plugin.DolphinActionRegistry.register(io.dolphin.runtime.plugin.DolphinHttpActionHandler())
    }
    
    // Anti-flicker state
    var lastNavScreen: String? = null
    private var lastNavTime: Long = 0

    /** Handler for UI interactions like button clicks or switches */
    var onAction: ((action: String, value: Any?) -> Unit)? = null

    // ─────────────────────────────────────────────────────
    // LOADING
    // ─────────────────────────────────────────────────────

    /**
     * Load a .dolp bundle from a file.
     * @param file The .dolp binary file to load.
     */
    fun loadFromFile(file: File) {
        Log.i(TAG, "Loading bundle from file: ${file.name} (${file.length()} bytes)")
        val bytes = file.readBytes()
        loadFromBytes(bytes)
    }

    /**
     * Load a .dolp bundle from an InputStream (e.g. assets).
     * @param stream InputStream of the .dolp file.
     */
    fun loadFromStream(stream: InputStream) {
        val bytes = stream.readBytes()
        stream.close()
        loadFromBytes(bytes)
    }

    /**
     * Load a .dolp bundle from a raw byte array.
     * @param bytes Raw .dolp bundle data.
     */
    fun loadFromBytes(bytes: ByteArray) {
        bundle = parser.parse(bytes)
        Log.i(TAG, "Bundle loaded: ${bundle?.screens?.size} screen(s), ${bundle?.components?.size} component(s)")
    }

    // ─────────────────────────────────────────────────────
    // RENDERING
    // ─────────────────────────────────────────────────────

    /**
     * Build a native Android View tree for a named screen.
     * Returns a ViewGroup that can be set as the content view.
     *
     * @param screenName The name of the screen to render.
     * @return An android.view.View representing the screen.
     */
    fun buildScreen(screenName: String): android.view.View {
        val b = bundle ?: throw IllegalStateException("No bundle loaded. Call loadFromFile() first.")
        val screen = b.screens.find { it.name == screenName }
            ?: throw IllegalArgumentException("Screen not found: \"$screenName\". Available: ${b.screens.map { it.name }}")

        Log.i(TAG, "Rendering screen: $screenName (${screen.componentCount} components)")
        
        viewFactory.onAction = { action, value ->
            Log.d(TAG, "⚡ Action Triggered: $action (value: $value)")
            val valueStr: String? = value?.toString()
            
            // 1. Intercept Hardware Actions
            val isHardwareAction = io.dolphin.runtime.hardware.DolphinHardwareBridge.handleHardwareAction(context, action, value)

            // 2. Intercept Custom Registered Actions (DolphinActionRegistry — Flutter MethodChannel equivalent)
            val isCustomAction = !isHardwareAction &&
                io.dolphin.runtime.plugin.DolphinActionRegistry.getHandlers().any { handler ->
                    if (handler.canHandle(action)) {
                        try { handler.handleAction(context, action, value) } catch (e: Exception) {
                            Log.e(TAG, "Custom action handler error: ${e.message}", e)
                            false
                        }
                    } else false
                }

            if (!isHardwareAction && !isCustomAction) {
                // 3. Intercept Offline Navigation
                // Supports both:
                //  - action = "nav:Success" (classic)
                //  - action = "nav", value = "Success" (some runtimes)
                val isNavWithColon = action.startsWith("nav:") || action.startsWith("tab:")
                val isNavSplit = (action == "nav" || action == "tab") && !valueStr.isNullOrBlank()

                if (isNavWithColon || isNavSplit) {
                    val targetScreen = if (isNavWithColon) action.substringAfter(":") else (valueStr ?: "")
                    if (getScreenNames().contains(targetScreen)) {
                        Log.i(TAG, "🧭 Native Navigation to: $targetScreen")

                        // Anti-flicker: record navigation
                        lastNavScreen = targetScreen
                        lastNavTime = System.currentTimeMillis()

                        // We need a way to tell the Activity to switch views.
                        // For now, we'll trigger the onAction listener.
                        this.onAction?.invoke(if (isNavWithColon) action else "nav:$targetScreen", valueStr)
                    } else {
                        this.onAction?.invoke(action, valueStr)
                    }
                } else {
                    this.onAction?.invoke(action, valueStr)
                }
                
                // 3. Notify Dev Server if connected
                hotPatch?.sendAction(action, value)
            }
        }
        val view = viewFactory.buildScreen(screen, b.components)
        
        // Force a layout pass in the next frame to prevent race conditions
        view.post {
            view.requestLayout()
        }
        
        return view
    }

    /**
     * Build the first/entry screen in the bundle.
     */
    fun buildEntryScreen(): android.view.View {
        val b = bundle ?: throw IllegalStateException("No bundle loaded.")
        val entry = b.screens.getOrNull(b.entryIndex)
            ?: b.screens.firstOrNull()
            ?: throw IllegalStateException("Bundle has no screens.")
        return buildScreen(entry.name)
    }

    /**
     * List all available screen names.
     */
    fun getScreenNames(): List<String> = bundle?.screens?.map { it.name } ?: emptyList()

    // ─────────────────────────────────────────────────────
    // HOT PATCH (Dev Mode)
    // ─────────────────────────────────────────────────────

    /**
     * Connect to the Dolphin Dev Server for hot binary patching.
     * Call this only during development.
     *
     * @param host   Dev server IP (e.g. "192.168.1.100" or "127.0.0.1" via adb forward)
     * @param port   Dev server port (default: 9091)
     * @param onPatch Callback when a patch is applied — use this to re-render the screen
     */
    fun connectDevServer(
        host: String = "127.0.0.1",
        port: Int = 9091,
        onPatch: (patchType: String, screenName: String?) -> Unit
    ) {
        hotPatch = HotPatchClient(host, port, object : HotPatchClient.Listener {
            override fun onFullReload(bundleBytes: ByteArray) {
                Log.i(TAG, "⚡ Hot patch: FULL_RELOAD (${bundleBytes.size} bytes)")
                android.os.Handler(context.mainLooper).post {
                    loadFromBytes(bundleBytes)
                    onPatch("FULL_RELOAD", null)
                }
            }

            override fun onPatchScreen(screenName: String, components: ByteArray, rawData: ByteArray) {
                android.os.Handler(context.mainLooper).post {
                    val now = System.currentTimeMillis()
                    if (screenName == lastNavScreen && (now - lastNavTime) < 100) {
                        Log.d(TAG, "⚡ Skipping patch for $screenName (flicker protection)")
                        bundle?.patchScreen(screenName, components, rawData)
                        return@post
                    }

                    Log.i(TAG, "🚀 [HOT PATCH] Received screen update for: $screenName | Size: ${components.size / 16} comps")
                    bundle?.patchScreen(screenName, components, rawData)
                    onPatch("PATCH_SCREEN", screenName)
                }
            }

            override fun onPatchComponent(index: Int, titanBinary: ByteArray) {
                Log.i(TAG, "⚡ Hot patch: PATCH_COMPONENT[$index]")
                android.os.Handler(context.mainLooper).post {
                    applyComponentPatch(index, titanBinary)
                }
            }

            override fun onPatchState(key: String, value: String) {
                Log.i(TAG, "⚡ Hot patch: PATCH_STATE [$key = $value]")
                android.os.Handler(context.mainLooper).post {
                    if (key == "app_alert" && value.contains("|")) {
                        val parts = value.split("|", limit = 2)
                        val title = parts[0]
                        val msg = parts[1]
                        try {
                            android.app.AlertDialog.Builder(context)
                                .setTitle(title)
                                .setMessage(msg)
                                .setPositiveButton("OK", null)
                                .show()
                        } catch (e: Exception) {
                            Log.e(TAG, "Alert show failed", e)
                            android.widget.Toast.makeText(context, "$title: $msg", android.widget.Toast.LENGTH_LONG).show()
                        }
                    }
                    DolphinStateEngine.handleAction("$key:=$value")
                }
            }

            override fun onNavigateTo(screenName: String) {
                Log.i(TAG, "🧭 Dev server commanded navigation to: $screenName")
                android.os.Handler(context.mainLooper).post {
                    onPatch("NAVIGATE_TO", screenName)
                }
            }

            override fun onOpenDrawer(drawerName: String) {
                Log.i(TAG, "📂 Dev server commanded opening drawer: $drawerName")
                android.os.Handler(context.mainLooper).post {
                    onPatch("OPEN_DRAWER", drawerName)
                }
            }

            override fun onConnected() {
                Log.i(TAG, "✅ Connected to Dev Server")
            }
            
            override fun onDisconnected(reason: String) {
                Log.w(TAG, "Dev server disconnected: $reason")
            }
        })
        hotPatch?.connect()
    }

    /**
     * Disconnect from dev server.
     */
    fun disconnectDevServer() {
        hotPatch?.disconnect()
        hotPatch = null
    }

    /**
     * Apply a targeted binary patch to a single component.
     * Updates both the in-memory bundle and the live native View.
     */
    fun applyComponentPatch(index: Int, titanBinary: ByteArray) {
        // Update bundle state
        bundle?.patchComponent(index, titanBinary)
        
        // Update live native view without full screen rebuild
        viewFactory.updateComponent(index, titanBinary)
    }

    // ─────────────────────────────────────────────────────
    // DIAGNOSTICS
    // ─────────────────────────────────────────────────────

    /** Returns a diagnostic string about the loaded bundle. */
    fun inspect(): String {
        val b = bundle
        if (b == null) return "No bundle loaded."
        return buildString {
            appendLine("🌊 Dolphin Bundle Inspection")
            appendLine("   Magic:      ${b.magic}")
            appendLine("   Version:    ${b.version}")
            appendLine("   Screens:    ${b.screens.size}")
            b.screens.forEach { s ->
                appendLine("     • ${s.name} (${s.componentCount} components, ${s.rawData.size} bytes)")
            }
            appendLine("   Components: ${b.components.size} (${b.components.size * 16} bytes)")
            appendLine("   Checksum:   ${if (b.checksumValid) "✅ valid" else "❌ invalid"}")
        }
    }
}
