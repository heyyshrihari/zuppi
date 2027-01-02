package com.heyyshrihari.voicetoclipboard

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.net.toUri
import com.heyyshrihari.voicetoclipboard.bubble.BubbleService
import com.heyyshrihari.voicetoclipboard.dictation.DictationState
import com.heyyshrihari.voicetoclipboard.ui.Ask
import com.heyyshrihari.voicetoclipboard.ui.HomeActions
import com.heyyshrihari.voicetoclipboard.ui.HomeScreen
import com.heyyshrihari.voicetoclipboard.ui.ZuppiTheme

class MainActivity : ComponentActivity() {
    private val settings get() = zuppi.settings

    /** What the screen asks the user for, if anything. */
    private var ask by mutableStateOf<Ask?>(null)

    /** The user wants the button, but something is still missing. */
    private var wantsBubble by mutableStateOf(false)

    private var afterMicrophone: () -> Unit = {}

    private val microphone = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            afterMicrophone()
        } else {
            wantsBubble = false
            // Android no longer asks: only its settings can change it.
            if (!shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) ask = Ask.Microphone
        }
    }

    // The button works without notifications too; they are only the way back to a hidden one.
    private val notifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) { startBubble() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val bars = SystemBarStyle.dark(getColor(R.color.canvas))
        enableEdgeToEdge(bars, bars)
        wantsBubble = savedInstanceState?.getBoolean(WANTS_BUBBLE) ?: false
        setContent {
            ZuppiTheme {
                HomeScreen(
                    dictation = zuppi.dictation,
                    languages = zuppi.languages,
                    ask = ask,
                    actions = HomeActions(
                        speak = { withMicrophone { zuppi.dictation.toggle() } },
                        switchBubble = { on -> if (on) turnBubbleOn() else turnBubbleOff() },
                        answer = ::answer,
                        open = ::openPage,
                    ),
                )
            }
        }
        if (savedInstanceState == null) onNewIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.action == ACTION_BUTTON_ON) turnBubbleOn()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(WANTS_BUBBLE, wantsBubble)
    }

    override fun onResume() {
        super.onResume()
        when {
            // Back from Android's settings.
            wantsBubble && ask == Ask.Overlay && Settings.canDrawOverlays(this) -> {
                ask = null
                turnBubbleOn()
            }
            // After a restart, an update, or when the system has ended it.
            settings.bubble && !BubbleService.running.value && BubbleService.isAllowed(this) -> BubbleService.start(this)
        }
    }

    override fun onStart() {
        super.onStart()
        zuppi.appOnScreen.value = true
    }

    override fun onStop() {
        super.onStop()
        zuppi.appOnScreen.value = false
        // Without the button's service, Android silences the microphone as soon as the app is gone.
        if (!BubbleService.running.value && !isChangingConfigurations) zuppi.dictation.stop()
    }

    private fun withMicrophone(action: () -> Unit) {
        // Stopping always works.
        if (zuppi.dictation.dictation.value.state is DictationState.Listening) return action()
        afterMicrophone = action
        // Answers at once if it is allowed already.
        microphone.launch(Manifest.permission.RECORD_AUDIO)
    }

    private fun turnBubbleOn() {
        wantsBubble = true
        withMicrophone {
            when {
                !Settings.canDrawOverlays(this) -> ask = Ask.Overlay
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> notifications.launch(Manifest.permission.POST_NOTIFICATIONS)
                else -> startBubble()
            }
        }
    }

    private fun startBubble() {
        if (!wantsBubble) return
        wantsBubble = false
        settings.bubble = true
        BubbleService.start(this)
    }

    private fun turnBubbleOff() {
        wantsBubble = false
        settings.bubble = false
        BubbleService.stop(this)
    }

    private fun answer(openSettings: Boolean) {
        val asked = ask ?: return
        if (!openSettings) {
            ask = null
            wantsBubble = false
            return
        }
        val app = Uri.fromParts("package", packageName, null)
        when (asked) {
            // `ask` stays until the user is back with the permission.
            Ask.Overlay -> open(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, app))
            Ask.Microphone -> {
                ask = null
                open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app))
            }
        }
    }

    private fun openPage(url: String) = open(Intent(Intent.ACTION_VIEW, url.toUri()))

    private fun open(intent: Intent) {
        try {
            startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            // A phone without such a screen or browser.
        }
    }

    companion object {
        const val ACTION_BUTTON_ON = "com.heyyshrihari.voicetoclipboard.BUTTON_ON"
        private const val WANTS_BUBBLE = "wants_bubble"
    }
}
