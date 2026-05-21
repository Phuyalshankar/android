package io.dolphin.runtime

import android.util.Log
import android.view.View
import android.widget.TextView
import android.graphics.Color
import androidx.core.graphics.ColorUtils

/**
 * 🐬 DolphinStateEngine
 *
 * Offline React Hook-like state management for Dolphin Native.
 */
object DolphinStateEngine {

    enum class Property { TEXT, BG_SHADE, ALPHA, TEXT_SIZE, VISIBILITY }

    data class Binding(
        val view: View,
        val property: Property,
        val colorCode: Int = 0 // Used for BG_SHADE
    )

    private val state   = mutableMapOf<String, Any>()
    private val initial = mutableMapOf<String, Any>()
    private val propertyBindings = mutableMapOf<String, MutableList<Binding>>()
    
    var themeLevel: Int = 0
        private set
    
    var onThemeChanged: ((level: Int) -> Unit)? = null

    fun declareIfAbsent(key: String, initialValue: Any) {
        if (!state.containsKey(key)) {
            state[key]   = initialValue
            initial[key] = initialValue
            Log.d("DolphinState", "Declared state: $key = $initialValue")
            if (key == "theme") {
                themeLevel = toNumber(initialValue).toInt().coerceIn(0, 255)
                onThemeChanged?.invoke(themeLevel)
            }
        }
    }

    /**
     * Bind a view's property to a state key.
     */
    fun bind(key: String, view: View, property: Property, initialValue: Any = 0, colorCode: Int = 0) {
        declareIfAbsent(key, initialValue)
        propertyBindings.getOrPut(key) { mutableListOf() }.add(Binding(view, property, colorCode))
        
        // Apply initial value
        applyBinding(view, property, state[key] ?: initialValue, colorCode)
    }

    /**
     * Compatibility helper for older text-only bindings
     */
    fun bind(key: String, view: TextView, initialValue: Any = 0) {
        bind(key, view as View, Property.TEXT, initialValue)
    }

    fun handleAction(action: String): Boolean {
        if (action == "toggle_theme") {
            themeLevel = if (themeLevel == 0) 255 else 0
            onThemeChanged?.invoke(themeLevel)
            return true
        }
        
        if (action.startsWith("nav:") || action.startsWith("tab:")) return false

        val colonIdx = action.indexOf(':')
        if (colonIdx < 0) return false

        val key = action.substring(0, colonIdx).trim()
        val cmd = action.substring(colonIdx + 1).trim()

        if (!state.containsKey(key)) return false

        val current: Any = state[key] ?: return false
        val newValue: Any = when {
            cmd == "toggle" -> {
                when (current) {
                    is Boolean -> !current
                    is Number  -> if (current.toInt() == 0) 1 else 0
                    else       -> if (current.toString() == "true") "false" else "true"
                }
            }
            cmd == "reset" -> initial[key] ?: 0
            cmd.startsWith("+") -> toNumber(current) + (cmd.drop(1).toDoubleOrNull() ?: 0.0)
            cmd.startsWith("-") -> toNumber(current) - (cmd.drop(1).toDoubleOrNull() ?: 0.0)
            cmd.startsWith("*") -> toNumber(current) * (cmd.drop(1).toDoubleOrNull() ?: 1.0)
            cmd.startsWith("/") -> {
                val d = cmd.drop(1).toDoubleOrNull() ?: 1.0
                if (d != 0.0) toNumber(current) / d else current
            }
            cmd.startsWith("=") -> {
                val raw = cmd.drop(1)
                raw.toDoubleOrNull() ?: raw.toBooleanStrictOrNull() ?: raw
            }
            else -> return false
        }

        updateState(key, newValue)
        return true
    }

    fun set(key: String, value: Any) {
        updateState(key, value)
    }

    fun updateState(key: String, value: Any) {
        val normalized: Any = if (value is Double && value == kotlin.math.floor(value)) value.toInt() else value
        state[key] = normalized

        // Global Theme Support: When "theme" state key changes, update engine level
        if (key == "theme") {
            themeLevel = toNumber(value).toInt().coerceIn(0, 255)
            onThemeChanged?.invoke(themeLevel)
        }

        propertyBindings[key]?.forEach { binding ->
            binding.view.post {
                applyBinding(binding.view, binding.property, normalized, binding.colorCode)
            }
        }
    }

    private fun applyBinding(view: View, property: Property, value: Any, colorCode: Int) {
        try {
            when (property) {
                Property.TEXT -> if (view is TextView) view.text = value.toString()
                Property.BG_SHADE -> {
                    val shade = (toNumber(value)).toInt().coerceIn(0, 255)
                    val color = ViewFactory.parseColor(colorCode, shade)
                    when (view) {
                        is com.google.android.material.card.MaterialCardView -> {
                            view.setCardBackgroundColor(android.content.res.ColorStateList.valueOf(color))
                        }
                        is com.google.android.material.button.MaterialButton -> {
                            view.backgroundTintList = android.content.res.ColorStateList.valueOf(color)
                        }
                        else -> {
                            view.setBackgroundColor(color)
                        }
                    }
                }
                Property.ALPHA -> {
                    val alpha = (toNumber(value) / 100.0).toFloat().coerceIn(0f, 1f)
                    view.alpha = alpha
                }
                Property.TEXT_SIZE -> {
                    if (view is TextView) {
                        val size = toNumber(value).toFloat().coerceIn(8f, 100f)
                        view.textSize = size
                    }
                }
                Property.VISIBILITY -> {
                    val visible = when(value) {
                        is Boolean -> value
                        is Number -> value.toInt() != 0
                        else -> value.toString() == "true"
                    }
                    view.visibility = if (visible) View.VISIBLE else View.GONE
                }
            }
        } catch (e: Exception) {
            Log.e("DolphinState", "ApplyBinding failed for $property", e)
        }
    }

    private fun toNumber(value: Any): Double = when (value) {
        is Number -> value.toDouble()
        is String -> value.toDoubleOrNull() ?: 0.0
        is Boolean -> if (value) 1.0 else 0.0
        else -> 0.0
    }

    fun reset() {
        state.clear()
        initial.clear()
        propertyBindings.clear()
    }

    fun get(key: String): Any? = state[key]
}
