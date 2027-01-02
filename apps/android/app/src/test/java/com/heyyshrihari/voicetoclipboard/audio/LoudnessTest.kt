package com.heyyshrihari.voicetoclipboard.audio

import org.junit.Assert.assertEquals
import org.junit.Test

class LoudnessTest {
    private fun pcm(vararg samples: Int) =
        samples.flatMap { listOf(it.toByte(), (it shr 8).toByte()) }.toByteArray()

    @Test
    fun `measures the samples`() {
        assertEquals(0f, loudness(ByteArray(0)))
        assertEquals(0f, loudness(pcm(0, 0)))
        assertEquals(0.5f, loudness(pcm(16384, -16384)), 1e-4f)
        assertEquals(1f, loudness(pcm(-32768, -32768)), 1e-4f)
        assertEquals(300f / 32768, loudness(pcm(300, -300)), 1e-4f)
    }
}
