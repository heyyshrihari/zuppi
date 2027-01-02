package com.heyyshrihari.voicetoclipboard.bubble

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.view.View
import com.heyyshrihari.voicetoclipboard.R
import com.heyyshrihari.voicetoclipboard.dictation.DictationState
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin

/** The round button with the five bars of the icon. Draws only while something changes, because it is there all day. */
@SuppressLint("ViewConstructor")
class BubbleView(context: Context) : View(context) {
    private val density = resources.displayMetrics.density
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
        strokeWidth = 3 * density
    }
    private val tick = Path()

    /** Heights of the bars, 0 to 1, moving towards their goal. */
    private val heights = RESTING.copyOf()

    var state: DictationState = DictationState.Resting
        set(value) {
            if (field == value) return
            field = value
            contentDescription = describe(value)
            invalidate()
        }

    var level = 0f
        set(value) {
            field = value
            if (state is DictationState.Listening) invalidate()
        }

    init {
        isClickable = true
        isHapticFeedbackEnabled = true
        // Screen readers say what happened without being asked.
        accessibilityLiveRegion = ACCESSIBILITY_LIVE_REGION_POLITE
        contentDescription = describe(state)
    }

    // Also how screen readers press the button.
    override fun performClick(): Boolean = super.performClick()

    private fun describe(state: DictationState) = context.getString(
        when (state) {
            DictationState.Resting -> R.string.bubble_resting
            is DictationState.Listening -> R.string.bubble_listening
            DictationState.Finishing -> R.string.bubble_finishing
            DictationState.Copied -> R.string.bubble_copied
            DictationState.NothingHeard -> R.string.nothing_heard
            is DictationState.Failed -> R.string.bubble_problem
        },
    )

    override fun onDraw(canvas: Canvas) {
        val center = width / 2f
        val radius = CIRCLE_DP / 2f * density
        val listening = state is DictationState.Listening
        val (background, mark) = when (state) {
            is DictationState.Listening, DictationState.Finishing -> R.color.live to R.color.on_live
            DictationState.Copied -> R.color.done to R.color.on_done
            is DictationState.Failed -> R.color.warn to R.color.on_warn
            else -> R.color.raised to R.color.ink
        }
        fill.color = context.getColor(background)
        fill.setShadowLayer(3 * density, 0f, density, 0x66000000)
        canvas.drawCircle(center, center, radius, fill)
        fill.clearShadowLayer()
        // Visible on dark wallpapers as well.
        stroke.color = 0x33FFFFFF
        stroke.strokeWidth = density
        canvas.drawCircle(center, center, radius - density / 2, stroke)
        stroke.color = context.getColor(mark)
        stroke.strokeWidth = 3 * density

        when (state) {
            DictationState.Copied -> drawTick(canvas, center)
            is DictationState.Failed -> drawExclamation(canvas, center)
            else -> drawBars(canvas, center, listening)
        }
    }

    private fun drawBars(canvas: Canvas, center: Float, listening: Boolean) {
        val animated = ValueAnimator.areAnimatorsEnabled()
        var moving = false
        for (i in heights.indices) {
            val goal = when {
                // Without animations, the color and the shape alone show that the microphone is on.
                listening && animated -> max(0.12f, (level.pow(0.6f) * 1.3f * WEIGHTS[i]).coerceAtMost(1f))
                state == DictationState.Finishing && animated -> 0.12f + 0.1f * (1 + sin(drawingTime / 120f + i)) / 2
                state == DictationState.Resting || listening -> RESTING[i]
                else -> 0.1f
            }
            val step = goal - heights[i]
            if (!animated || kotlin.math.abs(step) < 0.01f) {
                heights[i] = goal
            } else {
                // Rises fast and falls slowly, like the meters that people know.
                heights[i] += step * if (step > 0) 0.5f else 0.2f
                moving = true
            }
            val x = center + (i - 2) * 6 * density
            val half = heights[i] * 11 * density
            // The red bar of the icon.
            if (i == 2 && state == DictationState.Resting) stroke.color = context.getColor(R.color.live)
            canvas.drawLine(x, center - half, x, center + half, stroke)
            if (i == 2) stroke.color = context.getColor(if (listening || state == DictationState.Finishing) R.color.on_live else R.color.ink)
        }
        if (moving || (state == DictationState.Finishing && animated)) postInvalidateOnAnimation()
    }

    private fun drawTick(canvas: Canvas, center: Float) {
        tick.rewind()
        tick.moveTo(center - 9 * density, center + density)
        tick.lineTo(center - 3 * density, center + 7 * density)
        tick.lineTo(center + 9 * density, center - 6 * density)
        canvas.drawPath(tick, stroke)
    }

    private fun drawExclamation(canvas: Canvas, center: Float) {
        canvas.drawLine(center, center - 10 * density, center, center + 3 * density, stroke)
        canvas.drawPoint(center, center + 10 * density, stroke)
    }

    companion object {
        const val CIRCLE_DP = 56

        /** With room for the shadow. */
        const val SIZE_DP = 64
        private val RESTING = floatArrayOf(0.2f, 0.55f, 1f, 0.55f, 0.2f)
        private val WEIGHTS = floatArrayOf(0.45f, 0.8f, 1f, 0.8f, 0.45f)
    }
}
