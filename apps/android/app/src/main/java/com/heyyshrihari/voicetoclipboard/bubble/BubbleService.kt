package com.heyyshrihari.voicetoclipboard.bubble

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import android.provider.Settings.canDrawOverlays
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.heyyshrihari.voicetoclipboard.MainActivity
import com.heyyshrihari.voicetoclipboard.R
import com.heyyshrihari.voicetoclipboard.dictation.DictationState
import com.heyyshrihari.voicetoclipboard.zuppi
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/**
 * Keeps the floating button alive.
 *
 * Android lets an app use the microphone over other apps only from a service that was started while the app was on the
 * screen. A tap on the button does not count. So the service starts when the user switches the button on, and stays.
 * The microphone itself stays off until a tap.
 */
class BubbleService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val controller get() = zuppi.dictation
    private var bubble: Bubble? = null

    private val screenOff = object : BroadcastReceiver() {
        // Nobody should be recorded by a phone that looks switched off.
        override fun onReceive(context: Context, intent: Intent) = controller.stop()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        createChannel(this)
        registerReceiver(screenOff, IntentFilter(Intent.ACTION_SCREEN_OFF))
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_OFF -> {
                zuppi.settings.bubble = false
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_HIDE -> hide()
            ACTION_SHOW -> show()
            else -> if (enterForeground()) show() else stopSelf()
        }
        // Android may not restart it with the microphone, so there is no point in asking for it.
        return START_NOT_STICKY
    }

    private fun enterForeground(): Boolean {
        if (mutableRunning.value) return true
        try {
            ServiceCompat.startForeground(
                this, NOTIFICATION, notification(hidden = false, listening = false),
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0,
            )
        } catch (e: RuntimeException) {
            // Not allowed now: the app was not on the screen, or a permission is missing.
            Log.w(TAG, "The service could not start: ${e.javaClass.simpleName}")
            return false
        }
        mutableRunning.value = true
        scope.launch {
            controller.dictation.map { it.state is DictationState.Listening }.distinctUntilChanged().collect { updateNotification() }
        }
        return true
    }

    private fun show() {
        if (bubble != null || !mutableRunning.value) return
        if (!canDrawOverlays(this)) return stopSelf()
        bubble = Bubble(this, scope, controller, zuppi.settings, zuppi.appOnScreen, SystemClock::elapsedRealtime, ::hide).also { it.show() }
        updateNotification()
    }

    private fun hide() {
        controller.stop()
        bubble?.remove()
        bubble = null
        updateNotification()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        bubble?.onConfigurationChanged()
    }

    override fun onDestroy() {
        controller.stop()
        unregisterReceiver(screenOff)
        bubble?.remove()
        bubble = null
        scope.cancel()
        mutableRunning.value = false
        super.onDestroy()
    }

    private fun updateNotification() {
        if (!mutableRunning.value) return
        val listening = controller.dictation.value.state is DictationState.Listening
        getSystemService(NotificationManager::class.java)
            .notify(NOTIFICATION, notification(hidden = bubble == null, listening))
    }

    private fun notification(hidden: Boolean, listening: Boolean): Notification {
        val text = when {
            listening -> R.string.notification_listening
            hidden -> R.string.notification_hidden
            else -> R.string.notification_ready
        }
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(getString(R.string.app_name))
            .setContentText(getString(text))
            .setContentIntent(openApp(this))
            .setOngoing(true)
            .setSilent(true)
            .setShowWhen(false)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .addAction(0, getString(if (hidden) R.string.show else R.string.hide), command(if (hidden) ACTION_SHOW else ACTION_HIDE))
            .addAction(0, getString(R.string.turn_off), command(ACTION_OFF))
            .build()
    }

    private fun command(action: String) = PendingIntent.getService(
        this, 0, Intent(this, BubbleService::class.java).setAction(action), PendingIntent.FLAG_IMMUTABLE,
    )

    companion object {
        private const val TAG = "BubbleService"
        private const val CHANNEL = "bubble"
        private const val NOTIFICATION = 1
        private const val RETURN_NOTIFICATION = 2
        private const val ACTION_HIDE = "hide"
        private const val ACTION_SHOW = "show"
        private const val ACTION_OFF = "off"

        private val mutableRunning = MutableStateFlow(false)
        val running: StateFlow<Boolean> = mutableRunning.asStateFlow()

        fun isAllowed(context: Context) = canDrawOverlays(context) &&
            context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

        /** Call only while the app is on the screen. Also brings a hidden button back. */
        fun start(context: Context) {
            try {
                // Not `startForegroundService`: that one ends the whole app if the system refuses the microphone.
                context.startService(Intent(context, BubbleService::class.java))
            } catch (e: IllegalStateException) {
                // The app left the screen in this moment. It tries again when it comes back.
                Log.w(TAG, "The service could not start: ${e.javaClass.simpleName}")
                return
            }
            context.getSystemService(NotificationManager::class.java).cancel(RETURN_NOTIFICATION)
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, BubbleService::class.java))
        }

        /** After a restart of the phone, only the user can bring the button back: Android wants the app on the screen. */
        fun offerReturn(context: Context) {
            val manager = context.getSystemService(NotificationManager::class.java)
            if (!manager.areNotificationsEnabled()) return
            createChannel(context)
            manager.notify(
                RETURN_NOTIFICATION,
                NotificationCompat.Builder(context, CHANNEL)
                    .setSmallIcon(R.drawable.ic_notification)
                    .setContentTitle(context.getString(R.string.return_title))
                    .setContentText(context.getString(R.string.return_text))
                    .setContentIntent(openApp(context))
                    .setAutoCancel(true)
                    .setSilent(true)
                    .build(),
            )
        }

        private fun openApp(context: Context) = PendingIntent.getActivity(
            context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
        )

        private fun createChannel(context: Context) {
            context.getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(CHANNEL, context.getString(R.string.channel), NotificationManager.IMPORTANCE_LOW)
                    .apply { setShowBadge(false) },
            )
        }
    }
}

/** After a restart or an update, the button is gone. */
class ReturnReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        if (context.zuppi.settings.bubble) BubbleService.offerReturn(context)
    }
}
