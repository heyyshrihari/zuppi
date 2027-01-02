package com.heyyshrihari.voicetoclipboard

import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.provider.ContactsContract
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.BySelector
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import com.heyyshrihari.voicetoclipboard.bubble.BubbleService
import com.heyyshrihari.voicetoclipboard.dictation.DictationState
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** The floating button while another app is open. Nobody speaks here, so the result is always "nothing heard". */
@RunWith(AndroidJUnit4::class)
class BubbleTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val device = UiDevice.getInstance(instrumentation)
    private val context: Context = instrumentation.targetContext
    private val app = context.packageName

    private fun text(id: Int) = context.getString(id)
    private fun find(selector: BySelector): UiObject2 =
        checkNotNull(device.wait(Until.findObject(selector), 8000)) { "not on the screen: $selector" }

    private fun button(description: Int) = find(By.pkg(app).desc(text(description)))

    @Before
    fun bubbleOverAnotherApp() {
        device.executeShellCommand("pm grant $app android.permission.RECORD_AUDIO")
        device.executeShellCommand("appops set $app SYSTEM_ALERT_WINDOW allow")
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            device.executeShellCommand("pm grant $app android.permission.POST_NOTIFICATIONS")
        }
        device.setOrientationNatural()
        context.zuppi.settings.bubble = true
        context.startActivity(
            checkNotNull(context.packageManager.getLaunchIntentForPackage(app)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        button(R.string.bubble_resting)
        context.startActivity(
            // Not the settings: Android hides such buttons there.
            Intent(Intent.ACTION_INSERT, ContactsContract.Contacts.CONTENT_URI)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK),
        )
        device.wait(Until.gone(By.text(text(R.string.tagline))), 5000)
    }

    private fun waitUntil(what: String, condition: () -> Boolean) {
        val end = SystemClock.elapsedRealtime() + 5000
        while (!condition()) {
            assertTrue("not $what", SystemClock.elapsedRealtime() < end)
            Thread.sleep(100)
        }
    }

    @After
    fun turnOff() {
        device.setOrientationNatural()
        device.unfreezeRotation()
        context.zuppi.settings.bubble = false
        BubbleService.stop(context)
        device.wait(Until.gone(By.pkg(app)), 5000)
    }

    @Test
    fun listensOverOtherApps() {
        button(R.string.bubble_resting).click()
        button(R.string.bubble_listening)
        find(By.text(text(R.string.listening)))
        // The system would report a silenced microphone within this time.
        Thread.sleep(2000)
        assertTrue(context.zuppi.dictation.dictation.value.state is DictationState.Listening)
        button(R.string.bubble_listening).click()
        find(By.text(text(R.string.nothing_heard)))
        button(R.string.bubble_resting)
    }

    @Test
    fun discards() {
        button(R.string.bubble_resting).click()
        find(By.desc(text(R.string.discard))).click()
        button(R.string.bubble_resting)
        assertEquals(DictationState.Resting, context.zuppi.dictation.dictation.value.state)
    }

    @Test
    fun snapsToAnEdgeAndFitsWhenTurned() {
        val middle = device.displayWidth / 2
        val start = button(R.string.bubble_resting).visibleBounds
        device.drag(start.centerX(), start.centerY(), middle - 150, device.displayHeight / 3, 30)
        // Android 10 reports a position from shortly before the end of the movement.
        waitUntil("at the edge") { button(R.string.bubble_resting).visibleBounds.left < device.displayWidth / 10 }
        device.setOrientationLandscape()
        waitUntil("turned") { device.displayWidth > device.displayHeight }
        waitUntil("inside the turned screen") {
            val bounds = button(R.string.bubble_resting).visibleBounds
            bounds.top >= 0 && bounds.bottom <= device.displayHeight && bounds.width() >= 100
        }
        button(R.string.bubble_resting).click()
        button(R.string.bubble_listening).click()
        button(R.string.bubble_resting)
    }

    @Test
    fun leavesTheAppsOwnButtonsFree() {
        context.startActivity(
            checkNotNull(context.packageManager.getLaunchIntentForPackage(app)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        find(By.text(text(R.string.speak))).click()
        find(By.text(text(R.string.stop_and_copy)))
        // Only the label of the floating button has this description.
        assertFalse(device.hasObject(By.desc(text(R.string.discard))))
        find(By.text(text(R.string.stop_and_copy))).click()
        find(By.text(text(R.string.speak)))
        assertFalse(context.zuppi.dictation.dictation.value.state is DictationState.Listening)
    }

    @Test
    fun survivesImpatientTapping() {
        button(R.string.bubble_resting)
        // Several changes before Android has drawn the first one.
        repeat(150) { round ->
            instrumentation.runOnMainSync { context.zuppi.dictation.toggle() }
            Thread.sleep(round % 12L)
        }
        instrumentation.runOnMainSync { context.zuppi.dictation.cancel() }
        button(R.string.bubble_resting)
        assertTrue(device.wait(Until.gone(By.pkg(app).desc(text(R.string.discard))), 5000))
        button(R.string.bubble_resting).click()
        button(R.string.bubble_listening).click()
    }

    @Test
    fun hidesAndComesBack() {
        val start = button(R.string.bubble_resting).visibleBounds
        device.drag(start.centerX(), start.centerY(), device.displayWidth / 2, (device.displayHeight * 0.9).toInt(), 40)
        assertTrue(device.wait(Until.gone(By.pkg(app).desc(text(R.string.bubble_resting))), 5000))
        assertTrue(BubbleService.running.value)
        device.openNotification()
        find(By.text(text(R.string.notification_hidden)))
        // Collapsed notifications show their buttons only after they are opened.
        if (!device.wait(Until.hasObject(By.text(text(R.string.show))), 1500)) {
            find(By.text(text(R.string.notification_hidden))).fling(androidx.test.uiautomator.Direction.DOWN)
        }
        find(By.text(text(R.string.show))).click()
        device.pressHome()
        // The microphone still works after all that.
        button(R.string.bubble_resting).click()
        assertNotNull(button(R.string.bubble_listening))
        button(R.string.bubble_listening).click()
    }

    @Test
    fun stopsWhenTheScreenGoesOff() {
        button(R.string.bubble_resting).click()
        button(R.string.bubble_listening)
        device.sleep()
        Thread.sleep(1500)
        assertFalse(context.zuppi.dictation.dictation.value.state is DictationState.Listening)
        device.wakeUp()
        device.executeShellCommand("wm dismiss-keyguard")
        Thread.sleep(3500)
        button(R.string.bubble_resting).click()
        button(R.string.bubble_listening).click()
    }
}
