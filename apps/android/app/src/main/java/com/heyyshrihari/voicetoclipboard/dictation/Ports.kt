package com.heyyshrihari.voicetoclipboard.dictation

import kotlinx.coroutines.channels.ReceiveChannel

/** What the dictation needs from the phone. The tests use fakes. */
interface Microphone {
    /** Opens the microphone. Throws [DictationException]. */
    fun open(onLevel: (Float) -> Unit): Recording
}

interface Recording {
    /** 16-bit little-endian mono samples at 16 kHz. Ends after [stop], or when the microphone is lost. */
    val audio: ReceiveChannel<ByteArray>

    /** Closes the microphone. What was recorded until now still arrives in [audio]. Can be called again. */
    fun stop()
}

interface SpeechEngine {
    /** Loads what [language] needs, if it is not loaded already, and starts a new session. */
    suspend fun start(language: String)
    suspend fun push(pcm: ByteArray): List<SpeechEvent>
    suspend fun finish(): List<SpeechEvent>
    suspend fun cancel()

    /** Frees the memory. The next [start] loads again. */
    suspend fun unload()
}

fun interface TextClipboard {
    /** Returns whether it worked. */
    fun copy(text: String): Boolean
}

/** An expected failure that the app can explain. Never holds recognized text. */
class DictationException(val problem: Problem, cause: Throwable? = null) : Exception(problem.name, cause)
