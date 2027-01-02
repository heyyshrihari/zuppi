package com.heyyshrihari.voicetoclipboard

import com.heyyshrihari.voicetoclipboard.dictation.Problem

/** One sentence that says what to do. */
fun explain(problem: Problem): Int = when (problem) {
    Problem.MicrophoneDenied -> R.string.problem_microphone_denied
    Problem.MicrophoneBusy -> R.string.problem_microphone_busy
    Problem.LanguageMissing -> R.string.problem_language_missing
    Problem.SpeechModel -> R.string.problem_speech_model
    Problem.Recognition -> R.string.problem_recognition
    Problem.Clipboard -> R.string.problem_clipboard
}
