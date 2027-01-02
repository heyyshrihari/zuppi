package com.heyyshrihari.voicetoclipboard.dictation

/** [join]: written without a space before it. */
data class Word(val text: String, val join: Boolean = false)

sealed interface SpeechEvent {
    /** Final words, after all earlier ones. */
    data class Commit(val words: List<Word>) : SpeechEvent

    /** Replaces all final words of the recording. */
    data class Replace(val words: List<Word>) : SpeechEvent

    /** Provisional words, replacing the previous provisional ones. */
    data class Partial(val words: List<Word>) : SpeechEvent
}

/** [partial] words are only shown; they are never part of the final text. */
data class Transcript(val committed: List<Word> = emptyList(), val partial: List<Word> = emptyList()) {
    fun plus(event: SpeechEvent): Transcript = when (event) {
        is SpeechEvent.Commit -> copy(committed = committed + event.words)
        is SpeechEvent.Replace -> copy(committed = event.words)
        is SpeechEvent.Partial -> copy(partial = event.words)
    }

    val finalText: String get() = committed.toText()
    val liveText: String get() = (committed + partial).toText()
}

fun List<Word>.toText(): String = buildString {
    for (word in this@toText) {
        if (!word.join && isNotEmpty() && !endsWith('\n')) append(' ')
        append(word.text)
    }
}.trim()
