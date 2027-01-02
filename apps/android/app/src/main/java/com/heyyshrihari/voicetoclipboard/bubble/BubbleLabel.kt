package com.heyyshrihari.voicetoclipboard.bubble

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.heyyshrihari.voicetoclipboard.R

/** Next to the button: the last words, the time, and a way to discard; or one sentence. */
@SuppressLint("ViewConstructor")
class BubbleLabel(context: Context, onDiscard: () -> Unit) : LinearLayout(context) {
    private val density = resources.displayMetrics.density

    private val words = TextView(context).apply {
        setTextColor(context.getColor(R.color.ink))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
        maxLines = 3
        // The button itself already speaks to screen readers.
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    private val time = TextView(context).apply {
        setTextColor(context.getColor(R.color.ink_soft))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        // Digits of equal width, so that nothing jumps.
        fontFeatureSettings = "tnum"
        setPadding(dp(12), 0, 0, 0)
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    private val discard = ImageView(context).apply {
        setImageResource(R.drawable.ic_close)
        setBackgroundResource(rippleBackground())
        scaleType = ImageView.ScaleType.CENTER
        contentDescription = context.getString(R.string.discard)
        isClickable = true
        setOnClickListener { onDiscard() }
    }

    init {
        orientation = HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        background = GradientDrawable().apply {
            setColor(context.getColor(R.color.raised))
            cornerRadius = 24 * density
            setStroke(dp(1), 0x33FFFFFF)
        }
        minimumHeight = dp(48)
        addView(words, LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f).apply { setMargins(dp(16), dp(12), 0, dp(12)) })
        addView(time)
        addView(discard, LayoutParams(dp(48), dp(48)))
    }

    /** One sentence takes only the room it needs; live words keep one width, so that nothing jumps. */
    var isMessage = false
        private set(value) {
            if (field == value) return
            field = value
            words.layoutParams = (words.layoutParams as LayoutParams).apply {
                width = if (value) LayoutParams.WRAP_CONTENT else 0
                weight = if (value) 0f else 1f
            }
        }

    fun limitWidth(widest: Int) {
        words.maxWidth = widest - dp(32)
    }

    fun showListening(text: String, elapsed: String) {
        isMessage = false
        words.text = text
        time.text = elapsed
        time.visibility = VISIBLE
        discard.visibility = VISIBLE
        setPadding(0, 0, 0, 0)
    }

    fun showMessage(text: String) {
        isMessage = true
        words.text = text
        time.visibility = GONE
        discard.visibility = GONE
        setPadding(0, 0, dp(16), 0)
    }

    private fun rippleBackground() = TypedValue().also {
        context.theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, it, true)
    }.resourceId

    private fun dp(value: Int) = (value * density).toInt()
}
