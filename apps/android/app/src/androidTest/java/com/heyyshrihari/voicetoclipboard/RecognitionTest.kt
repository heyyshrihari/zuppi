package com.heyyshrihari.voicetoclipboard

import android.os.SystemClock
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.heyyshrihari.voicetoclipboard.dictation.DictationController
import com.heyyshrihari.voicetoclipboard.dictation.DictationState
import com.heyyshrihari.voicetoclipboard.dictation.Microphone
import com.heyyshrihari.voicetoclipboard.dictation.Recording
import com.heyyshrihari.voicetoclipboard.engine.TinyAsrEngine
import com.heyyshrihari.voicetoclipboard.models.ModelCatalog
import com.heyyshrihari.voicetoclipboard.models.ModelStore
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

/** The real engine with the real models, on the processor of the phone. */
@RunWith(AndroidJUnit4::class)
class RecognitionTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val store = ModelStore(
        instrumentation.targetContext.cacheDir.resolve("test-models"),
        { instrumentation.targetContext.assets.open("models/${it.sha256}.model") },
    )

    /** The recorded sentence, in the form that the microphone delivers. */
    private fun speech(): List<ByteArray> {
        val wav = instrumentation.context.assets.open("report.wav").readBytes()
        val rate = ByteBuffer.wrap(wav).order(ByteOrder.LITTLE_ENDIAN).getInt(24)
        val samples = ByteBuffer.wrap(wav, 44, wav.size - 44).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        val count = (samples.remaining().toLong() * 16_000 / rate).toInt()
        val pcm = ByteBuffer.allocate(count * 2).order(ByteOrder.LITTLE_ENDIAN)
        for (i in 0 until count) {
            val at = i.toDouble() * rate / 16_000
            val from = samples[at.toInt()]
            val to = samples[minOf(at.toInt() + 1, samples.remaining() - 1)]
            pcm.putShort((from + (to - from) * (at - at.toInt())).toInt().toShort())
        }
        return pcm.array().toList().chunked(1600) { it.toByteArray() }
    }

    private class FileMicrophone(private val speech: List<ByteArray>) : Microphone {
        override fun open(onLevel: (Float) -> Unit) = object : Recording {
            override val audio = Channel<ByteArray>(Channel.UNLIMITED).apply { speech.forEach(::trySend) }
            override fun stop() {
                audio.close()
            }
        }
    }

    @Test
    fun writesWhatWasSaid() = runBlocking {
        val scope = CoroutineScope(Dispatchers.Main)
        val copied = mutableListOf<String>()
        val engine = TinyAsrEngine(store)
        val speech = speech()
        val controller = DictationController(
            scope, FileMicrophone(speech), engine, { copied += it; true }, { ModelCatalog.DEFAULT.code }, SystemClock::elapsedRealtime,
        )
        // The first time includes unpacking and loading the model; the second time it is in memory.
        repeat(2) { round ->
            val started = SystemClock.elapsedRealtime()
            instrumentation.runOnMainSync {
                controller.start()
                controller.stop()
            }
            withTimeout(60_000) { controller.dictation.first { it.state !is DictationState.Listening && it.state != DictationState.Finishing } }
            assertEquals(DictationState.Copied, controller.dictation.value.state)
            val seconds = speech.size / 20f
            Log.i("RecognitionTest", "round $round: $seconds s of speech in ${SystemClock.elapsedRealtime() - started} ms")
        }
        assertEquals(List(2) { EXPECTED }, copied.map { text -> text.lowercase().filter { it.isLetter() || it == ' ' } })
        engine.unload()
        scope.cancel()
    }

    private companion object {
        const val EXPECTED = "please send the updated project report to the marketing team before friday"
    }
}
