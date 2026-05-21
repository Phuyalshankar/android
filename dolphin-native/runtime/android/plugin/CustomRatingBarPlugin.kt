package io.dolphin.runtime.plugin

import android.content.Context
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.RatingBar
import android.widget.TextView
import android.widget.LinearLayout
import android.util.Log
import io.dolphin.runtime.ViewFactory
import io.dolphin.runtime.DolphinStateEngine

/**
 * 🌟 CustomRatingBarPlugin
 *
 * Example custom DolphinUIPlugin demonstrating how any developer can create
 * a native Android View and register it with a custom type code.
 *
 * Maps to typeCode: 0x51
 *
 * Usage in UniversalUIImporter (JS side):
 *   { type: 'RatingBar', stateKey: 'rating', label: 'Rate this!' }
 *
 * In app setup (Kotlin):
 *   DolphinPluginRegistry.register(CustomRatingBarPlugin())
 */
class CustomRatingBarPlugin : DolphinUIPlugin {
    override val typeCode: Byte = 0x51

    override fun createView(ctx: Context, bin: ByteArray, factory: ViewFactory): View {
        val stateKey  = factory.nextStr().trim()
        val label     = factory.nextStr().trim()
        val numStars  = 5

        val container = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(16, 8, 16, 8)
        }

        // Label
        if (label.isNotEmpty()) {
            val tv = TextView(ctx).apply {
                text      = label
                textSize  = 14f
                setTextColor(Color.DKGRAY)
                gravity   = Gravity.CENTER_HORIZONTAL
            }
            container.addView(tv)
        }

        // RatingBar
        val ratingBar = RatingBar(ctx).apply {
            this.numStars   = numStars
            stepSize        = 0.5f
            rating          = 0f
            layoutParams    = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).also { it.gravity = Gravity.CENTER_HORIZONTAL }
        }

        // Bind initial value from state if stateKey exists
        if (stateKey.isNotEmpty()) {
            val current = DolphinStateEngine.get(stateKey)
            if (current is Number) ratingBar.rating = current.toFloat()

            ratingBar.setOnRatingBarChangeListener { _, rating, fromUser ->
                if (fromUser) {
                    Log.d("RatingBarPlugin", "Rating changed: $rating → state[$stateKey]")
                    DolphinStateEngine.set(stateKey, rating)
                    factory.onAction?.invoke("rating:$stateKey", rating)
                }
            }
        }

        container.addView(ratingBar)
        factory.applyStyles(container, bin)
        return container
    }
}
