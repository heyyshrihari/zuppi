package com.heyyshrihari.voicetoclipboard.dictation

import org.junit.Assert.assertEquals
import org.junit.Test

class TranscriptTest {
    @Test
    fun `only final words become the text`() {
        val transcript = Transcript()
            .plus(SpeechEvent.Commit(listOf(Word("Hello"))))
            .plus(SpeechEvent.Partial(listOf(Word("word"))))
            .plus(SpeechEvent.Partial(listOf(Word("world."))))
        assertEquals("Hello", transcript.finalText)
        assertEquals("Hello world.", transcript.liveText)
    }

    @Test
    fun `a replacement takes the place of all final words`() {
        val transcript = Transcript()
            .plus(SpeechEvent.Commit(listOf(Word("one"), Word("two"))))
            .plus(SpeechEvent.Replace(listOf(Word("Three."))))
        assertEquals("Three.", transcript.finalText)
    }

    @Test
    fun `joined words have no space`() {
        assertEquals("ab c", listOf(Word("a"), Word("b", join = true), Word("c")).toText())
        assertEquals("one\ntwo", listOf(Word("one\n"), Word("two")).toText())
        assertEquals("", emptyList<Word>().toText())
    }
}
