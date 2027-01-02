package com.heyyshrihari.voicetoclipboard.dictation

enum class Problem {
    MicrophoneDenied,

    /** Another app, or a call, has the microphone, or the system does not allow it now. */
    MicrophoneBusy,
    LanguageMissing,
    SpeechModel,
    Recognition,
    Clipboard,
}

sealed interface DictationState {
    data object Resting : DictationState

    /** [endsAt]: when it stops by itself. Both are times of the controller's clock. */
    data class Listening(val since: Long, val endsAt: Long) : DictationState
    data object Finishing : DictationState
    data object Copied : DictationState
    data object NothingHeard : DictationState
    data class Failed(val problem: Problem) : DictationState
}

data class Dictation(
    val state: DictationState = DictationState.Resting,
    val transcript: Transcript = Transcript(),
    /** The text of the last finished recording; empty while a new one runs. */
    val finalText: String = "",
)
