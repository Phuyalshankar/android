package io.dolphin.runtime

import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.content.res.ColorStateList
import android.graphics.Color
import com.google.android.material.card.MaterialCardView

/**
 * Extension file for ViewFactory containing Layout Containers.
 */

fun ViewFactory.createListView(bin: ByteArray): View {
    val action = nextStr() // Read action string
    
    val scrollView = ScrollView(ctx).apply {
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
        isFillViewport = true
        
        if (action.isNotEmpty()) {
            isClickable = true
            isFocusable = true
            setOnClickListener { onAction?.invoke(action, "ListView") }
        }
    }
    
    val layout = LinearLayout(ctx).apply {
        orientation = LinearLayout.VERTICAL
        layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        applyStyles(this, bin)
        
        val count = bin[13].toInt() and 0xFF
        val gap = (bin[12].toInt() shr 4) and 0x0F
        
        repeat(count) { i ->
            buildComp()?.let { child ->
                val clp = child.layoutParams as? LinearLayout.LayoutParams ?: LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                if (gap > 0 && i > 0) clp.topMargin += dp(gap * 4)
                child.layoutParams = clp
                addView(child)
            }
        }
    }
    
    scrollView.addView(layout)
    return scrollView
}

fun ViewFactory.createColumn(bin: ByteArray, isCard: Boolean = false): View {
    val action = nextStr()
    
    val layout = if (isCard) {
        MaterialCardView(ctx).apply {
            radius = dp(10).toFloat()
            cardElevation = dp(4).toFloat()
            setCardBackgroundColor(ColorStateList.valueOf(Color.WHITE))
            useCompatPadding = true
            preventCornerOverlap = true
            clipChildren = false
            clipToPadding = false
        }
    } else {
        LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            clipChildren = false
            clipToPadding = false
        }
    }

    if (action.isNotEmpty()) {
        layout.isClickable = true
        layout.isFocusable = true
        layout.setOnClickListener { onAction?.invoke(action, if (isCard) "Card" else "Column") }
    }

    val inner = if (isCard) {
        val l = LinearLayout(ctx)
        l.orientation = if ((bin[12].toInt() and 0x0F) == 1) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        applyGravity(l, bin)
        val lp = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        l.layoutParams = lp
        l.setBackgroundColor(Color.TRANSPARENT) 
        (layout as MaterialCardView).addView(l)
        l
    } else {
        val l = layout as LinearLayout
        l.orientation = if ((bin[12].toInt() and 0x0F) == 1) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        applyGravity(l, bin)
        l
    }
    
    applyStyles(layout, bin)
    
    val count = bin[13].toInt() and 0xFF
    val orientation = bin[12].toInt() and 0x0F
    val gap = (bin[12].toInt() shr 4) and 0x0F
    
    repeat(count) { i ->
        buildComp()?.let { child ->
            val clp = child.layoutParams as? LinearLayout.LayoutParams ?: LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            if (gap > 0 && i > 0) {
                if (orientation == 1) clp.leftMargin += dp(gap * 4) else clp.topMargin += dp(gap * 4)
            }
            if (clp.weight > 0) {
                if (orientation == 1) clp.width = 0 else clp.height = 0
            }
            child.layoutParams = clp
            if (inner is ViewGroup) inner.addView(child)
        }
    }
    return layout
}

fun ViewFactory.createRow(bin: ByteArray): View {
    val action = nextStr()
    val layout = LinearLayout(ctx).apply {
        orientation = LinearLayout.HORIZONTAL
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        clipChildren = false
        clipToPadding = false
        
        if (action.isNotEmpty()) {
            isClickable = true
            isFocusable = true
            setOnClickListener { onAction?.invoke(action, "Row") }
        }
        
        applyStyles(this, bin)
        applyGravity(this, bin)
    }
    
    val count = bin[13].toInt() and 0xFF
    val gap = (bin[12].toInt() shr 4) and 0x0F
    repeat(count) { i ->
        buildComp()?.let { child ->
            val clp = child.layoutParams as? LinearLayout.LayoutParams ?: LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            if (gap > 0 && i > 0) clp.leftMargin += dp(gap * 4)
            if (clp.weight > 0) {
                clp.width = 0
            } else if (clp.width == ViewGroup.LayoutParams.MATCH_PARENT) {
                clp.width = ViewGroup.LayoutParams.WRAP_CONTENT
            }
            child.layoutParams = clp
            layout.addView(child)
        }
    }
    return layout
}

fun ViewFactory.createHorizontalListView(bin: ByteArray): View {
    val action = nextStr() // Read action string
    
    val scrollView = android.widget.HorizontalScrollView(ctx).apply {
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        isFillViewport = true
        clipChildren = false
        clipToPadding = false
        isHorizontalScrollBarEnabled = false // Clean premium look
        
        if (action.isNotEmpty()) {
            isClickable = true
            isFocusable = true
            setOnClickListener { onAction?.invoke(action, "HorizontalListView") }
        }
    }
    
    val layout = LinearLayout(ctx).apply {
        orientation = LinearLayout.HORIZONTAL
        layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        clipChildren = false
        clipToPadding = false
        applyStyles(this, bin)
        
        val count = bin[13].toInt() and 0xFF
        val gap = (bin[12].toInt() shr 4) and 0x0F
        
        repeat(count) { i ->
            buildComp()?.let { child ->
                val clp = child.layoutParams as? LinearLayout.LayoutParams ?: LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                // Force wrap_content width so children chip/cards layout horizontally without stretching to MATCH_PARENT
                clp.width = ViewGroup.LayoutParams.WRAP_CONTENT
                if (gap > 0 && i > 0) clp.leftMargin += dp(gap * 4)
                child.layoutParams = clp
                addView(child)
            }
        }
    }
    
    scrollView.addView(layout)
    return scrollView
}
