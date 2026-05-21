package io.dolphin.runtime.plugin

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import android.util.Log

/**
 * 🌊 DolphinToastActionHandler
 *
 * Built-in action handler for showing native Android toasts from layouts.
 *
 * Usage in any layout action:
 *   action="toast:Hello from Dolphin!"
 *   action="toast:short:Message here"  ← short duration
 *   action="toast:long:Message here"   ← long duration
 */
class DolphinToastActionHandler : DolphinActionHandler {
    private val TAG = "DolphinToast"

    override fun canHandle(action: String): Boolean {
        return action.startsWith("toast:")
    }

    override fun handleAction(ctx: Context, action: String, value: Any?): Boolean {
        Log.d(TAG, "Handling toast action: $action")
        val parts = action.split(":", limit = 3)

        val (duration, message) = when {
            parts.size >= 3 && (parts[1] == "short" || parts[1] == "long") -> {
                val dur = if (parts[1] == "long") Toast.LENGTH_LONG else Toast.LENGTH_SHORT
                Pair(dur, parts[2])
            }
            parts.size >= 2 -> Pair(Toast.LENGTH_SHORT, parts[1])
            else -> Pair(Toast.LENGTH_SHORT, value?.toString() ?: "")
        }

        if (message.isBlank()) return false

        Handler(Looper.getMainLooper()).post {
            Toast.makeText(ctx, message, duration).show()
        }
        return true
    }
}
