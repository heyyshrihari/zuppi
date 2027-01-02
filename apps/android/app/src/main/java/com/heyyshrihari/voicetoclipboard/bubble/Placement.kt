package com.heyyshrihari.voicetoclipboard.bubble

import kotlin.math.roundToInt

/** The part of the screen that the button may use, in pixels. */
data class Area(val left: Int, val top: Int, val right: Int, val bottom: Int) {
    val width get() = right - left
    val height get() = bottom - top
}

data class Position(val x: Int, val y: Int)

/** Where the button rests: at an edge, at a height from 0 (top) to 1 (bottom). Fits every screen and orientation. */
data class Placement(val onRight: Boolean, val height: Float) {
    fun position(area: Area, size: Int) = Position(
        x = if (onRight) area.right - size else area.left,
        y = area.top + ((area.height - size).coerceAtLeast(0) * height.coerceIn(0f, 1f)).roundToInt(),
    )

    companion object {
        val DEFAULT = Placement(onRight = true, height = 0.4f)

        /** The button snaps to the nearer edge. */
        fun nearest(x: Int, y: Int, area: Area, size: Int) = Placement(
            onRight = x + size / 2 >= area.left + area.width / 2,
            height = ((y - area.top).toFloat() / (area.height - size).coerceAtLeast(1)).coerceIn(0f, 1f),
        )
    }
}

/** The last words that fit into [length] characters. */
fun lastWords(text: String, length: Int): String {
    if (text.length <= length) return text
    val tail = text.takeLast(length - 1)
    val space = tail.indexOf(' ')
    // Cut between words, unless one word fills everything.
    return "…" + if (space in 0 until tail.lastIndex) tail.substring(space + 1) else tail
}

/** The remaining time is only shown near the end. */
fun remainingSeconds(now: Long, endsAt: Long): Long? = ((endsAt - now + 999) / 1000).takeIf { it in 0..30 }

fun formatElapsed(ms: Long): String {
    val seconds = maxOf(0, ms / 1000)
    return "%d:%02d".format(java.util.Locale.ROOT, seconds / 60, seconds % 60)
}
