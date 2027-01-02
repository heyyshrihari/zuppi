package com.heyyshrihari.voicetoclipboard.engine

import android.os.Process
import com.heyyshrihari.voicetoclipboard.dictation.DictationException
import com.heyyshrihari.voicetoclipboard.dictation.Problem
import com.heyyshrihari.voicetoclipboard.dictation.SpeechEngine
import com.heyyshrihari.voicetoclipboard.dictation.SpeechEvent
import com.heyyshrihari.voicetoclipboard.dictation.Word
import com.heyyshrihari.voicetoclipboard.engine.rust.Recognizer
import com.heyyshrihari.voicetoclipboard.engine.rust.SpeechException
import com.heyyshrihari.voicetoclipboard.engine.rust.SpeechWord
import com.heyyshrihari.voicetoclipboard.models.ModelCatalog
import com.heyyshrihari.voicetoclipboard.models.ModelStore
import java.util.concurrent.Executors
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.withContext
import com.heyyshrihari.voicetoclipboard.engine.rust.SpeechEvent as NativeEvent

/** Runs the Rust engine on a thread of its own. Keeps one language model in memory. */
class TinyAsrEngine(private val store: ModelStore) : SpeechEngine {
    private val dispatcher = Executors.newSingleThreadExecutor { task ->
        Thread({
            // The words should appear while the user speaks, even if other apps are busy.
            Process.setThreadPriority(Process.THREAD_PRIORITY_DISPLAY)
            task.run()
        }, "speech")
    }.asCoroutineDispatcher()

    private var recognizer: Recognizer? = null
    private var loaded: String? = null

    override suspend fun start(language: String) {
        val model = ModelCatalog.language(language).model
        val asr = store.local(model) ?: throw DictationException(Problem.LanguageMissing)
        val vad = store.local(ModelCatalog.VAD) ?: throw DictationException(Problem.LanguageMissing)
        call {
            if (loaded != model.sha256) {
                release()
                recognizer = Recognizer(asr.path, vad.path, THREADS)
                loaded = model.sha256
            }
            active().start(language)
        }
    }

    override suspend fun push(pcm: ByteArray): List<SpeechEvent> = call { active().push(pcm).map(::translate) }

    override suspend fun finish(): List<SpeechEvent> = call { active().finish().map(::translate) }

    override suspend fun cancel() = call { recognizer?.cancel() ?: Unit }

    override suspend fun unload() = call { release() }

    private fun active() = recognizer ?: throw DictationException(Problem.SpeechModel)

    private fun release() {
        recognizer?.close()
        recognizer = null
        loaded = null
    }

    private suspend fun <T> call(block: () -> T): T = withContext(dispatcher) {
        try {
            block()
        } catch (e: SpeechException) {
            // After a crash the engine is of no further use; the next recording loads a new one.
            release()
            throw DictationException(if (e is SpeechException.Model) Problem.SpeechModel else Problem.Recognition, e)
        }
    }

    private fun translate(event: NativeEvent): SpeechEvent = when (event) {
        is NativeEvent.Commit -> SpeechEvent.Commit(event.words.map(::word))
        is NativeEvent.Replace -> SpeechEvent.Replace(event.words.map(::word))
        is NativeEvent.Partial -> SpeechEvent.Partial(event.words.map(::word))
    }

    private fun word(word: SpeechWord) = Word(word.text, word.join)

    private companion object {
        /** Most phones have two to four fast cores. More threads would land on the slow ones. */
        val THREADS = 2u
    }
}
