package io.dolphin.runtime.plugin

import android.content.Context
import android.graphics.Color
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import android.view.Gravity
import io.dolphin.runtime.ViewFactory

/**
 * A sample External Plugin that demonstrates how third-party developers
 * can add new UI components to the Dolphin Engine.
 * 
 * Maps to typeCode 0x50.
 */
class VideoPlayerPlugin : DolphinUIPlugin {
    override val typeCode: Byte = 0x50

    override fun createView(ctx: Context, bin: ByteArray, factory: ViewFactory): View {
        // Read action or text if needed using the factory
        val action = factory.nextStr()
        val videoUrl = factory.nextStr()
        
        // Return a mock video player view for demonstration
        return FrameLayout(ctx).apply {
            setBackgroundColor(Color.BLACK)
            
            val label = TextView(ctx).apply {
                text = "▶ VIDEO PLAYER PLUGIN\n$videoUrl"
                setTextColor(Color.WHITE)
                gravity = Gravity.CENTER
            }
            
            addView(label, FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, 
                FrameLayout.LayoutParams.MATCH_PARENT
            ))
            
            // Factory handles standard padding, margin, borders automatically!
            factory.applyStyles(this, bin)
        }
    }
}
