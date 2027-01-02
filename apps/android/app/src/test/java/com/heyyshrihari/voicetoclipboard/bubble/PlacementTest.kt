package com.heyyshrihari.voicetoclipboard.bubble

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PlacementTest {
    private val upright = Area(0, 100, 1000, 2100)
    private val sideways = Area(100, 50, 2100, 950)

    @Test
    fun `snaps to the nearer edge`() {
        assertEquals(Placement(false, 0.5f), Placement.nearest(300, 1000, upright, 200))
        assertEquals(Placement(true, 0.5f), Placement.nearest(450, 1000, upright, 200))
    }

    @Test
    fun `stays inside the screen`() {
        assertEquals(Position(800, 100), Placement.nearest(5000, -300, upright, 200).position(upright, 200))
        assertEquals(Position(0, 1900), Placement.nearest(-50, 9000, upright, 200).position(upright, 200))
    }

    @Test
    fun `keeps its place when the phone is turned`() {
        val placement = Placement.nearest(0, 1000, upright, 200)
        assertEquals(Position(0, 1000), placement.position(upright, 200))
        assertEquals(Position(100, 400), placement.position(sideways, 200))
    }

    @Test
    fun `shows the end of long texts`() {
        assertEquals("short", lastWords("short", 10))
        assertEquals("…three four", lastWords("one two three four", 13))
        assertEquals("…fghij", lastWords("abcdefghij", 6))
    }

    @Test
    fun `counts the time`() {
        assertEquals("0:00", formatElapsed(-5))
        assertEquals("1:05", formatElapsed(65_900))
        assertNull(remainingSeconds(0, 31_000))
        assertEquals(30L, remainingSeconds(0, 30_000))
        assertEquals(1L, remainingSeconds(0, 500))
    }
}
