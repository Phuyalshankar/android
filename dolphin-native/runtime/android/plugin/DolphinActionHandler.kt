package io.dolphin.runtime.plugin

import android.content.Context

/**
 * 🌊 DolphinActionHandler
 *
 * Interface for registering custom logical actions that run natively on the Android device.
 * Equivalent to Flutter's MethodChannel handlers.
 */
interface DolphinActionHandler {
    /**
     * Determine if this handler should handle the given action string.
     */
    fun canHandle(action: String): Boolean

    /**
     * Process the action. Return true if handled successfully.
     */
    fun handleAction(ctx: Context, action: String, value: Any?): Boolean
}

/**
 * Registry to hold all external and built-in dynamic action handlers.
 */
object DolphinActionRegistry {
    private val handlers = mutableListOf<DolphinActionHandler>()

    fun register(handler: DolphinActionHandler) {
        handlers.add(handler)
    }

    fun getHandlers(): List<DolphinActionHandler> = handlers
}
