package com.heyyshrihari.voicetoclipboard.dictation

import com.heyyshrihari.voicetoclipboard.dictation.DictationState.Copied
import com.heyyshrihari.voicetoclipboard.dictation.DictationState.Failed
import com.heyyshrihari.voicetoclipboard.dictation.DictationState.Finishing
import com.heyyshrihari.voicetoclipboard.dictation.DictationState.Listening
import com.heyyshrihari.voicetoclipboard.dictation.DictationState.NothingHeard
import com.heyyshrihari.voicetoclipboard.dictation.DictationState.Resting
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Runs the whole flow: microphone, recognition, clipboard. Knows nothing about windows or services.
 *
 * Everything happens on the one thread of [scope]. The microphone opens at once and its sound waits in a queue while
 * the speech model loads, so no first word is lost and the model need not stay in memory all day.
 */
class DictationController(
    private val scope: CoroutineScope,
    private val microphone: Microphone,
    private val engine: SpeechEngine,
    private val clipboard: TextClipboard,
    private val language: () -> String,
    private val now: () -> Long,
) {
    private val mutableDictation = MutableStateFlow(Dictation())
    val dictation: StateFlow<Dictation> = mutableDictation.asStateFlow()

    private val mutableLevel = MutableStateFlow(0f)

    /** The loudness, 0 to 1. Changes many times a second. */
    val level: StateFlow<Float> = mutableLevel.asStateFlow()

    private var recording: Recording? = null
    private var session: Job? = null
    private var unloading: Job? = null

    private val state get() = mutableDictation.value.state

    /** What the button does. */
    fun toggle() {
        when (state) {
            is Listening -> stop()
            Finishing -> Unit
            else -> start()
        }
    }

    fun start() {
        if (state is Listening || state == Finishing) return
        // A cancelled recording may still be cleaning up the engine.
        val previous = session
        unloading?.cancel()
        val recording = try {
            microphone.open { level -> if (state is Listening) mutableLevel.value = level }
        } catch (e: DictationException) {
            mutableDictation.value = Dictation(Failed(e.problem))
            return
        }
        this.recording = recording
        val since = now()
        mutableDictation.value = Dictation(Listening(since, since + MAX_RECORDING_MS))
        session = scope.launch {
            val timeout = launch {
                delay(MAX_RECORDING_MS)
                stop()
            }
            val result = try {
                previous?.join()
                recognize(recording)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Failed((e as? DictationException)?.problem ?: Problem.Recognition)
            } finally {
                timeout.cancel()
                recording.stop()
            }
            settle(result)
        }
    }

    /** Ends the recording and copies its text. */
    fun stop() {
        if (state !is Listening) return
        mutableDictation.update { it.copy(state = Finishing) }
        mutableLevel.value = 0f
        recording?.stop()
    }

    /** Discards the recording. The clipboard is not touched. */
    fun cancel() {
        if (state !is Listening && state != Finishing) return
        recording?.stop()
        session?.cancel()
        settle(Resting)
        mutableDictation.value = Dictation()
    }

    /** Back to the quiet state after a result was shown. */
    fun acknowledge() {
        if (state is Listening || state == Finishing) return
        mutableDictation.update { it.copy(state = Resting) }
    }

    /** Copies the last text again. */
    fun copyAgain() {
        val text = mutableDictation.value.finalText
        if (text.isEmpty()) return
        mutableDictation.update { it.copy(state = if (clipboard.copy(text)) Copied else Failed(Problem.Clipboard)) }
    }

    private suspend fun recognize(recording: Recording): DictationState {
        try {
            engine.start(language())
            for (pcm in recording.audio) show(engine.push(pcm))
            // The microphone may also have ended by itself, as with a phone call: keep what was said so far.
            val lost = state is Listening
            stop()
            show(engine.finish())
            if (lost && mutableDictation.value.transcript.finalText.isEmpty()) return Failed(Problem.MicrophoneBusy)
        } catch (e: Exception) {
            withContext(NonCancellable) { runCatching { engine.cancel() } }
            throw e
        }
        val text = mutableDictation.value.transcript.finalText
        // Without words, the user keeps what is on the clipboard.
        if (text.isEmpty()) return NothingHeard
        mutableDictation.update { it.copy(finalText = text) }
        return if (clipboard.copy(text)) Copied else Failed(Problem.Clipboard)
    }

    private fun show(events: List<SpeechEvent>) {
        if (events.isEmpty()) return
        mutableDictation.update { it.copy(transcript = events.fold(it.transcript, Transcript::plus)) }
    }

    private fun settle(result: DictationState) {
        mutableLevel.value = 0f
        recording = null
        mutableDictation.update { it.copy(state = result, transcript = it.transcript.copy(partial = emptyList())) }
        unloading?.cancel()
        unloading = scope.launch {
            delay(UNLOAD_AFTER_MS)
            engine.unload()
        }
    }

    companion object {
        /** A forgotten recording ends by itself. */
        const val MAX_RECORDING_MS = 5 * 60_000L

        /** How long the speech model stays in memory for the next recording. */
        const val UNLOAD_AFTER_MS = 2 * 60_000L
    }
}
