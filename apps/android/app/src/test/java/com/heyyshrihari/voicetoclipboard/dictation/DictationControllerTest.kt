package com.heyyshrihari.voicetoclipboard.dictation

import com.heyyshrihari.voicetoclipboard.dictation.DictationState.Copied
import com.heyyshrihari.voicetoclipboard.dictation.DictationState.Failed
import com.heyyshrihari.voicetoclipboard.dictation.DictationState.Finishing
import com.heyyshrihari.voicetoclipboard.dictation.DictationState.Listening
import com.heyyshrihari.voicetoclipboard.dictation.DictationState.NothingHeard
import com.heyyshrihari.voicetoclipboard.dictation.DictationState.Resting
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class DictationControllerTest {
    private class FakeRecording : Recording {
        override val audio = Channel<ByteArray>(Channel.UNLIMITED)
        var stopped = false
        fun hear(word: String) = audio.trySend(word.encodeToByteArray())
        override fun stop() {
            stopped = true
            audio.close()
        }
    }

    private class FakeMicrophone : Microphone {
        val recordings = mutableListOf<FakeRecording>()
        var problem: Problem? = null
        var onLevel: (Float) -> Unit = {}
        override fun open(onLevel: (Float) -> Unit): Recording {
            problem?.let { throw DictationException(it) }
            this.onLevel = onLevel
            return FakeRecording().also { recordings += it }
        }
    }

    /** Recognizes every chunk as one word. */
    private class FakeEngine : SpeechEngine {
        val calls = mutableListOf<String>()
        var loading = CompletableDeferred(Unit)
        var broken = false
        override suspend fun start(language: String) {
            loading.await()
            calls += "start $language"
        }

        override suspend fun push(pcm: ByteArray): List<SpeechEvent> {
            if (broken) throw IllegalStateException()
            return listOf(SpeechEvent.Commit(listOf(Word(pcm.decodeToString()))))
        }

        override suspend fun finish(): List<SpeechEvent> = emptyList<SpeechEvent>().also { calls += "finish" }
        override suspend fun cancel() {
            calls += "cancel"
        }

        override suspend fun unload() {
            calls += "unload"
        }
    }

    private val microphone = FakeMicrophone()
    private val engine = FakeEngine()
    private val copied = mutableListOf<String>()
    private var clipboardWorks = true

    private fun TestScope.controller() = DictationController(
        backgroundScope, microphone, engine, { text -> clipboardWorks.also { if (it) copied += text } }, { "en" }, { currentTime },
    )

    private val DictationController.state get() = dictation.value.state

    @Test
    fun `speaks, stops and copies`() = runTest {
        val controller = controller()
        controller.toggle()
        assertTrue(controller.state is Listening)
        microphone.recordings.single().hear("Hello")
        runCurrent()
        assertEquals("Hello", controller.dictation.value.transcript.liveText)
        controller.toggle()
        assertEquals(Finishing, controller.state)
        assertTrue(microphone.recordings.single().stopped)
        runCurrent()
        assertEquals(Copied, controller.state)
        assertEquals(listOf("Hello"), copied)
    }

    @Test
    fun `no word is lost while the model loads`() = runTest {
        engine.loading = CompletableDeferred()
        val controller = controller()
        controller.start()
        val recording = microphone.recordings.single()
        recording.hear("First")
        recording.hear("second")
        runCurrent()
        controller.stop()
        runCurrent()
        assertEquals(Finishing, controller.state)
        engine.loading.complete(Unit)
        runCurrent()
        assertEquals(listOf("First second"), copied)
    }

    @Test
    fun `silence leaves the clipboard alone`() = runTest {
        val controller = controller()
        controller.start()
        runCurrent()
        controller.stop()
        runCurrent()
        assertEquals(NothingHeard, controller.state)
        assertEquals(emptyList<String>(), copied)
    }

    @Test
    fun `a discarded recording copies nothing, and the next one starts clean`() = runTest {
        val controller = controller()
        controller.start()
        microphone.recordings[0].hear("Wrong")
        runCurrent()
        controller.cancel()
        assertEquals(Dictation(), controller.dictation.value)
        assertTrue(microphone.recordings[0].stopped)
        controller.start()
        microphone.recordings[1].hear("Right")
        runCurrent()
        controller.stop()
        runCurrent()
        assertEquals(listOf("Right"), copied)
        assertEquals(listOf("start en", "cancel", "start en", "finish"), engine.calls)
    }

    @Test
    fun `discarding while finishing copies nothing`() = runTest {
        engine.loading = CompletableDeferred()
        val controller = controller()
        controller.start()
        microphone.recordings.single().hear("Wrong")
        controller.stop()
        runCurrent()
        controller.cancel()
        engine.loading.complete(Unit)
        runCurrent()
        assertEquals(Resting, controller.state)
        assertEquals(emptyList<String>(), copied)
    }

    @Test
    fun `a lost microphone keeps what was said`() = runTest {
        val controller = controller()
        controller.start()
        microphone.recordings.single().hear("Kept")
        microphone.recordings.single().audio.close()
        runCurrent()
        assertEquals(Copied, controller.state)
        assertEquals(listOf("Kept"), copied)
    }

    @Test
    fun `a microphone lost before the first word is explained`() = runTest {
        val controller = controller()
        controller.start()
        microphone.recordings.single().audio.close()
        runCurrent()
        assertEquals(Failed(Problem.MicrophoneBusy), controller.state)
        assertEquals(emptyList<String>(), copied)
    }

    @Test
    fun `a forgotten recording ends by itself`() = runTest {
        val controller = controller()
        controller.start()
        microphone.recordings.single().hear("Long")
        advanceTimeBy(DictationController.MAX_RECORDING_MS - 1)
        assertTrue(controller.state is Listening)
        advanceTimeBy(2)
        runCurrent()
        assertEquals(Copied, controller.state)
    }

    @Test
    fun `explains a refused microphone and tries again`() = runTest {
        val controller = controller()
        microphone.problem = Problem.MicrophoneBusy
        controller.toggle()
        assertEquals(Failed(Problem.MicrophoneBusy), controller.state)
        microphone.problem = null
        controller.toggle()
        assertTrue(controller.state is Listening)
    }

    @Test
    fun `a broken engine closes the microphone`() = runTest {
        val controller = controller()
        engine.broken = true
        controller.start()
        microphone.recordings.single().hear("x")
        runCurrent()
        assertEquals(Failed(Problem.Recognition), controller.state)
        assertTrue(microphone.recordings.single().stopped)
        assertEquals(listOf("start en", "cancel"), engine.calls)
    }

    @Test
    fun `text that could not be copied can be copied again`() = runTest {
        val controller = controller()
        clipboardWorks = false
        controller.start()
        microphone.recordings.single().hear("Text")
        controller.stop()
        runCurrent()
        assertEquals(Failed(Problem.Clipboard), controller.state)
        clipboardWorks = true
        controller.copyAgain()
        assertEquals(Copied, controller.state)
        assertEquals(listOf("Text"), copied)
    }

    @Test
    fun `frees the model after a while, but not during a recording`() = runTest {
        val controller = controller()
        controller.start()
        runCurrent()
        controller.stop()
        runCurrent()
        advanceTimeBy(DictationController.UNLOAD_AFTER_MS - 1)
        controller.start()
        advanceTimeBy(DictationController.UNLOAD_AFTER_MS + 1)
        assertFalse("unload" in engine.calls)
        controller.stop()
        runCurrent()
        advanceTimeBy(DictationController.UNLOAD_AFTER_MS + 1)
        assertEquals("unload", engine.calls.last())
    }

    @Test
    fun `the level counts only while listening`() = runTest {
        val controller = controller()
        controller.start()
        microphone.onLevel(0.5f)
        assertEquals(0.5f, controller.level.value)
        controller.stop()
        microphone.onLevel(0.7f)
        assertEquals(0f, controller.level.value)
    }
}
