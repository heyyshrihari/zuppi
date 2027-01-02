package com.heyyshrihari.voicetoclipboard.audio

import kotlin.math.sqrt

/** The root mean square of 16-bit little-endian samples, 0 to 1. */
fun loudness(pcm: ByteArray): Float {
    val samples = pcm.size / 2
    if (samples == 0) return 0f
    var sum = 0.0
    for (i in 0 until samples) {
        val sample = (pcm[2 * i].toInt() and 0xff) or (pcm[2 * i + 1].toInt() shl 8)
        sum += sample.toDouble() * sample
    }
    return (sqrt(sum / samples) / 32768).toFloat()
}
