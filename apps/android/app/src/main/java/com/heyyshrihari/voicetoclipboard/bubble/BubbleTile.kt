package com.heyyshrihari.voicetoclipboard.bubble

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.heyyshrihari.voicetoclipboard.MainActivity
import com.heyyshrihari.voicetoclipboard.zuppi
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** Switches the floating button from the quick settings. */
class BubbleTile : TileService() {
    private var watching: Job? = null

    override fun onStartListening() {
        watching = CoroutineScope(Dispatchers.Main.immediate).launch {
            BubbleService.running.collect { running ->
                qsTile?.apply {
                    state = if (running) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
                    updateTile()
                }
            }
        }
    }

    override fun onStopListening() {
        watching?.cancel()
    }

    // The newer call does not exist on older phones.
    @SuppressLint("StartActivityAndCollapseDeprecated")
    override fun onClick() {
        if (BubbleService.running.value) {
            zuppi.settings.bubble = false
            BubbleService.stop(this)
            return
        }
        // The service can only start with the app on the screen.
        val open = Intent(this, MainActivity::class.java)
            .setAction(MainActivity.ACTION_BUTTON_ON).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE))
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(open)
        }
    }
}
