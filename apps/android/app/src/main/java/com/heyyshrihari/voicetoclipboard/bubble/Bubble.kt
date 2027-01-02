package com.heyyshrihari.voicetoclipboard.bubble

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.hardware.display.DisplayManager
import android.os.Build
import android.view.ContextThemeWrapper
import android.view.Display
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowInsets
import android.view.WindowManager
import android.view.WindowManager.LayoutParams
import android.view.animation.DecelerateInterpolator
import android.widget.TextView
import com.heyyshrihari.voicetoclipboard.MainActivity
import com.heyyshrihari.voicetoclipboard.R
import com.heyyshrihari.voicetoclipboard.Settings
import com.heyyshrihari.voicetoclipboard.dictation.Dictation
import com.heyyshrihari.voicetoclipboard.dictation.DictationController
import com.heyyshrihari.voicetoclipboard.dictation.DictationState
import com.heyyshrihari.voicetoclipboard.dictation.Problem
import com.heyyshrihari.voicetoclipboard.explain
import kotlin.math.hypot
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch

/** The button over other apps: its windows, its gestures, and what it says. Lives as long as it is on the screen. */
// Left and right are the real edges of the screen here, whichever way the language is written.
@SuppressLint("RtlHardcoded")
class Bubble(
    service: Context,
    private val scope: CoroutineScope,
    private val controller: DictationController,
    private val settings: Settings,
    private val appOnScreen: StateFlow<Boolean>,
    private val now: () -> Long,
    private val onHide: () -> Unit,
) {
    private val context = ContextThemeWrapper(overlayContext(service), R.style.Theme_Zuppi)
    private val windows = context.getSystemService(WindowManager::class.java)
    private val density = context.resources.displayMetrics.density
    private val size = dp(BubbleView.SIZE_DP)

    private val button = BubbleView(context)
    private val buttonParams = params(size, size)
    private val label = BubbleLabel(context) {
        button.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        controller.cancel()
    }
    private val labelParams = params(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT)
    private val target = TextView(context).apply {
        setText(R.string.hide)
        setTextColor(context.getColor(R.color.ink))
        gravity = Gravity.CENTER
        background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(context.getColor(R.color.raised))
            setStroke(dp(1), 0x66FFFFFF)
        }
    }
    private val targetParams = params(dp(TARGET_DP), dp(TARGET_DP)).apply { flags = flags or LayoutParams.FLAG_NOT_TOUCHABLE }

    /** What is on the screen. `isAttachedToWindow` would say so only after the next frame: too late for fast taps. */
    private val shown = mutableSetOf<View>()

    private var placement = settings.placement(landscape())
    private var labelAllowed = true
    private var moving: ValueAnimator? = null
    private var fading: Job? = null
    private val jobs = mutableListOf<Job>()

    fun show() {
        place()
        put(button, buttonParams)
        button.setOnTouchListener(Gestures())
        button.setOnClickListener { press() }
        jobs += scope.launch { controller.level.collect { button.level = it } }
        jobs += scope.launch {
            var previous: DictationState? = null
            // `collectLatest`: a new state ends the waiting of the previous one.
            combine(controller.dictation, appOnScreen, ::Pair).collectLatest { (dictation, inApp) ->
                val changed = previous?.javaClass != dictation.state.javaClass
                val first = previous == null
                previous = dictation.state
                render(dictation, changed && !first, inApp)
            }
        }
    }

    fun remove() {
        jobs.forEach(Job::cancel)
        fading?.cancel()
        moving?.cancel()
        shown.toList().forEach(::take)
    }

    /** The phone was turned, or its screen size changed. */
    fun onConfigurationChanged() {
        moving?.cancel()
        placement = settings.placement(landscape())
        place()
        update(button, buttonParams)
        if (label in shown) placeLabel()
    }

    private fun press() {
        val failed = controller.dictation.value.state as? DictationState.Failed
        when (failed?.problem) {
            // Only the app itself can ask for these.
            Problem.MicrophoneDenied, Problem.LanguageMissing -> {
                controller.acknowledge()
                context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            Problem.Clipboard -> controller.copyAgain()
            else -> controller.toggle()
        }
    }

    private suspend fun render(dictation: Dictation, changed: Boolean, inApp: Boolean) {
        val state = dictation.state
        button.state = state
        if (changed) feel(state)
        keepScreenOn(state is DictationState.Listening)
        if (state == DictationState.Resting) fadeLater() else wake()
        // The app shows the same words, and the label would cover its buttons.
        labelAllowed = !inApp
        when (state) {
            DictationState.Resting, DictationState.Finishing -> hideLabel()
            is DictationState.Listening -> {
                val text = lastWords(dictation.transcript.liveText, LABEL_LENGTH)
                while (true) {
                    val time = now()
                    val left = remainingSeconds(time, state.endsAt)
                    label.showListening(
                        text.ifEmpty { context.getString(R.string.listening) },
                        if (left == null) formatElapsed(time - state.since) else context.getString(R.string.stops_in, left),
                    )
                    showLabel()
                    delay(1000 - (time - state.since) % 1000)
                }
            }
            DictationState.Copied -> {
                // Android 13 shows its own message, so this one is only for the first times.
                if (!inApp && settings.copiedExplained < EXPLAIN_TIMES) {
                    if (changed) settings.copiedExplained++
                    label.showMessage(context.getString(R.string.copied_paste_anywhere))
                    showLabel()
                    delay(3000)
                } else {
                    hideLabel()
                    delay(2000)
                }
                controller.acknowledge()
            }
            DictationState.NothingHeard -> {
                label.showMessage(context.getString(R.string.nothing_heard))
                showLabel()
                delay(3000)
                controller.acknowledge()
            }
            is DictationState.Failed -> {
                label.showMessage(context.getString(explain(state.problem)))
                showLabel()
                delay(8000)
                controller.acknowledge()
            }
        }
    }

    /** Colors alone would leave out people who cannot tell them apart. Follows the phone's own vibration setting. */
    private fun feel(state: DictationState) {
        val modern = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
        button.performHapticFeedback(
            when (state) {
                is DictationState.Listening -> HapticFeedbackConstants.LONG_PRESS
                DictationState.Copied -> if (modern) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
                DictationState.NothingHeard, is DictationState.Failed ->
                    if (modern) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
                else -> return
            },
        )
    }

    private fun keepScreenOn(on: Boolean) {
        val flags = if (on) buttonParams.flags or LayoutParams.FLAG_KEEP_SCREEN_ON
        else buttonParams.flags and LayoutParams.FLAG_KEEP_SCREEN_ON.inv()
        if (flags == buttonParams.flags) return
        buttonParams.flags = flags
        update(button, buttonParams)
    }

    private fun wake() {
        fading?.cancel()
        button.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(120).start()
    }

    private fun fadeLater() {
        fading?.cancel()
        fading = scope.launch {
            delay(3000)
            button.animate().alpha(0.6f).scaleX(0.9f).scaleY(0.9f).setDuration(300).start()
        }
    }

    private fun showLabel() {
        if (!labelAllowed) return hideLabel()
        placeLabel()
        put(label, labelParams)
    }

    private fun hideLabel() {
        take(label)
    }

    /** Beside the button, on the side with room, and centered on it. */
    private fun placeLabel() {
        val area = area()
        val widest = (area.width - size - dp(16)).coerceAtMost(dp(300))
        label.limitWidth(widest)
        labelParams.width = if (label.isMessage) LayoutParams.WRAP_CONTENT else widest
        val onRight = buttonParams.x + size / 2 >= area.left + area.width / 2
        // Counted from the edge of the button's side, whatever width the text needs.
        labelParams.gravity = Gravity.TOP or if (onRight) Gravity.RIGHT else Gravity.LEFT
        labelParams.x = if (onRight) screenWidth() - buttonParams.x else buttonParams.x + size
        labelParams.y = buttonParams.y + (size - dp(48)) / 2
        update(label, labelParams)
    }

    private fun place() {
        val position = placement.position(area(), size)
        buttonParams.x = position.x
        buttonParams.y = position.y
    }

    private fun settle() {
        placement = Placement.nearest(buttonParams.x, buttonParams.y, area(), size)
        settings.savePlacement(landscape(), placement)
        val fromX = buttonParams.x
        val fromY = buttonParams.y
        val to = placement.position(area(), size)
        moving = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 220
            interpolator = DecelerateInterpolator(2f)
            addUpdateListener {
                val part = it.animatedValue as Float
                buttonParams.x = (fromX + (to.x - fromX) * part).toInt()
                buttonParams.y = (fromY + (to.y - fromY) * part).toInt()
                update(button, buttonParams)
            }
            addListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) {
                    if (label in shown) placeLabel()
                }
            })
            start()
        }
    }

    private fun showTarget() {
        val area = area()
        targetParams.x = area.left + (area.width - targetParams.width) / 2
        targetParams.y = area.bottom - targetParams.height - dp(24)
        put(target, targetParams)
    }

    private fun overTarget(): Boolean {
        val dx = buttonParams.x + size / 2f - (targetParams.x + targetParams.width / 2f)
        val dy = buttonParams.y + size / 2f - (targetParams.y + targetParams.height / 2f)
        return hypot(dx, dy) < dp(TARGET_DP) * 0.75f
    }

    private inner class Gestures : View.OnTouchListener {
        private val slop = ViewConfiguration.get(context).scaledTouchSlop
        private var downX = 0f
        private var downY = 0f
        private var startX = 0
        private var startY = 0
        private var dragging = false
        private var inTarget = false

        // Screen readers and keyboards use `performClick` directly.
        @SuppressLint("ClickableViewAccessibility")
        override fun onTouch(view: View, event: MotionEvent): Boolean {
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    moving?.cancel()
                    wake()
                    downX = event.rawX
                    downY = event.rawY
                    startX = buttonParams.x
                    startY = buttonParams.y
                    dragging = false
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - downX
                    val dy = event.rawY - downY
                    if (!dragging && hypot(dx, dy) > slop) {
                        dragging = true
                        inTarget = false
                        // While it listens, the button can be moved but not hidden by accident.
                        if (controller.dictation.value.state !is DictationState.Listening) showTarget()
                    }
                    if (dragging) drag(startX + dx.toInt(), startY + dy.toInt())
                }
                MotionEvent.ACTION_UP -> if (dragging) drop() else view.performClick().also { rest() }
                MotionEvent.ACTION_CANCEL -> if (dragging) drop(cancelled = true) else rest()
            }
            return true
        }

        private fun drag(x: Int, y: Int) {
            val area = area()
            buttonParams.x = x.coerceIn(area.left, area.right - size)
            buttonParams.y = y.coerceIn(area.top, area.bottom - size)
            update(button, buttonParams)
            if (label in shown) placeLabel()
            if (target !in shown) return
            val over = overTarget()
            if (over != inTarget) {
                inTarget = over
                button.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                target.animate().scaleX(if (over) 1.2f else 1f).scaleY(if (over) 1.2f else 1f).setDuration(120).start()
            }
        }

        private fun drop(cancelled: Boolean = false) {
            dragging = false
            take(target)
            if (inTarget && !cancelled) onHide() else settle().also { rest() }
            inTarget = false
        }

        private fun rest() {
            if (controller.dictation.value.state == DictationState.Resting) fadeLater()
        }
    }

    private fun put(view: View, params: LayoutParams) {
        if (view in shown) return
        windows.addView(view, params)
        shown += view
    }

    private fun take(view: View) {
        if (shown.remove(view)) windows.removeViewImmediate(view)
    }

    private fun update(view: View, params: LayoutParams) {
        if (view in shown) windows.updateViewLayout(view, params)
    }

    private fun landscape() = context.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE

    @Suppress("DEPRECATION")
    private fun screenWidth(): Int =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) windows.currentWindowMetrics.bounds.width()
        else android.util.DisplayMetrics().also(windows.defaultDisplay::getMetrics).widthPixels

    /** The screen without the bars of the system and the camera hole. */
    @Suppress("DEPRECATION")
    private fun area(): Area {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val metrics = windows.currentWindowMetrics
            val insets = metrics.windowInsets
                .getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
            val bounds = metrics.bounds
            return Area(insets.left, insets.top, bounds.width() - insets.right, bounds.height() - insets.bottom)
        }
        val metrics = android.util.DisplayMetrics().also(windows.defaultDisplay::getMetrics)
        return Area(0, dp(32), metrics.widthPixels, metrics.heightPixels)
    }

    private fun params(width: Int, height: Int) = LayoutParams(
        width, height, LayoutParams.TYPE_APPLICATION_OVERLAY,
        // Never takes the keyboard away from the app below.
        LayoutParams.FLAG_NOT_FOCUSABLE or LayoutParams.FLAG_LAYOUT_IN_SCREEN or LayoutParams.FLAG_LAYOUT_NO_LIMITS,
        PixelFormat.TRANSLUCENT,
    ).apply {
        gravity = Gravity.TOP or Gravity.LEFT
        title = "Zuppi"
        layoutInDisplayCutoutMode = LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            fitInsetsTypes = 0
            layoutInDisplayCutoutMode = LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        }
    }

    private fun dp(value: Int) = (value * density).toInt()

    private companion object {
        const val TARGET_DP = 88
        const val LABEL_LENGTH = 70
        const val EXPLAIN_TIMES = 3

        /** A service has no screen of its own; this gives the sizes of the real one. */
        fun overlayContext(service: Context): Context {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return service
            val display = service.getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY)
            return service.createDisplayContext(display).createWindowContext(LayoutParams.TYPE_APPLICATION_OVERLAY, null)
        }
    }
}
