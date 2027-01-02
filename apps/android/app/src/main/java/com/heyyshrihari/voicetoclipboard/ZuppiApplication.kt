package com.heyyshrihari.voicetoclipboard

import android.app.Application
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.SystemClock
import com.heyyshrihari.voicetoclipboard.audio.PhoneMicrophone
import com.heyyshrihari.voicetoclipboard.dictation.DictationController
import com.heyyshrihari.voicetoclipboard.dictation.TextClipboard
import com.heyyshrihari.voicetoclipboard.engine.TinyAsrEngine
import com.heyyshrihari.voicetoclipboard.models.Languages
import com.heyyshrihari.voicetoclipboard.models.ModelCatalog
import com.heyyshrihari.voicetoclipboard.models.ModelStore
import java.io.FileNotFoundException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow

/** Holds what the app's screen and the floating button share. Everything runs on the main thread. */
class ZuppiApplication : Application() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    val settings by lazy { Settings(this) }

    /** Whether the app itself is open, and so shows the words already. */
    val appOnScreen = MutableStateFlow(false)

    private val store by lazy {
        ModelStore(
            // Left out of backups: it can be downloaded again.
            directory = noBackupFilesDir.resolve("models"),
            bundled = { file ->
                try {
                    assets.open("models/${file.sha256}.model")
                } catch (_: FileNotFoundException) {
                    null
                }
            },
        )
    }

    val languages by lazy {
        Languages(
            scope, store, setOf(ModelCatalog.DEFAULT.model, ModelCatalog.VAD), ModelCatalog.language(settings.language),
        ) { settings.language = it.code }
    }

    val dictation by lazy {
        DictationController(
            scope = scope,
            microphone = PhoneMicrophone(this),
            engine = TinyAsrEngine(store),
            clipboard = PhoneClipboard(this),
            language = { settings.language },
            now = SystemClock::elapsedRealtime,
        )
    }
}

val Context.zuppi get() = applicationContext as ZuppiApplication

private class PhoneClipboard(private val context: Context) : TextClipboard {
    override fun copy(text: String): Boolean = try {
        context.getSystemService(ClipboardManager::class.java)
            .setPrimaryClip(ClipData.newPlainText(context.getString(R.string.app_name), text))
        true
    } catch (_: RuntimeException) {
        // For example, a text that is too long for the system.
        false
    }
}
