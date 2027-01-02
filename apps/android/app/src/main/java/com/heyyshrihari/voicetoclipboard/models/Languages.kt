package com.heyyshrihari.voicetoclipboard.models

import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class LanguageChoices(
    val selected: Language,
    /** Files that are on the phone, or came with the app. */
    val available: Set<ModelFile>,
    val downloading: Language? = null,
    /** 0 to 1. */
    val progress: Float = 0f,
    val failed: Language? = null,
)

/** The language the user speaks, and the download it may need. */
class Languages(
    private val scope: CoroutineScope,
    private val store: ModelStore,
    private val bundled: Set<ModelFile>,
    selected: Language,
    private val save: (Language) -> Unit,
) {
    private val mutableChoices = MutableStateFlow(LanguageChoices(selected, available()))
    val choices: StateFlow<LanguageChoices> = mutableChoices.asStateFlow()

    private var download: Job? = null

    /** Selects the language, after downloading it if needed. Until then the previous one stays. */
    fun choose(language: Language) {
        cancelDownload()
        if (language.model in available()) return select(language)
        mutableChoices.update { it.copy(downloading = language, progress = 0f, failed = null) }
        download = scope.launch {
            val worked = try {
                store.install(ModelCatalog.VAD) {}
                store.install(language.model) { bytes ->
                    mutableChoices.update { it.copy(progress = bytes.toFloat() / language.model.bytes) }
                }
                true
            } catch (e: CancellationException) {
                throw e
            } catch (_: IOException) {
                false
            }
            mutableChoices.update { it.copy(downloading = null, progress = 0f, available = available()) }
            if (worked) select(language) else mutableChoices.update { it.copy(failed = language) }
        }
    }

    fun cancelDownload() {
        download?.cancel()
        mutableChoices.update { it.copy(downloading = null, progress = 0f, failed = null) }
    }

    /** Frees the storage of a language that is not in use. */
    fun remove(language: Language) {
        val choices = mutableChoices.value
        if (language.model == choices.selected.model || language.model in bundled || choices.downloading != null) return
        scope.launch {
            store.retainOnly(choices.available - language.model)
            mutableChoices.update { it.copy(available = available()) }
        }
    }

    fun canRemove(language: Language) = language.model !in bundled && language.model != mutableChoices.value.selected.model

    private fun select(language: Language) {
        save(language)
        mutableChoices.update { it.copy(selected = language, failed = null, available = available()) }
    }

    private fun available(): Set<ModelFile> =
        bundled + (ModelCatalog.LANGUAGES.map { it.model } + ModelCatalog.VAD).filter(store::isInstalled)
}
