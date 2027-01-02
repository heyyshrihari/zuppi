package com.heyyshrihari.voicetoclipboard.audio

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioRecordingConfiguration
import android.media.MediaRecorder
import android.os.Process
import com.heyyshrihari.voicetoclipboard.dictation.DictationException
import com.heyyshrihari.voicetoclipboard.dictation.Microphone
import com.heyyshrihari.voicetoclipboard.dictation.Problem
import com.heyyshrihari.voicetoclipboard.dictation.Recording
import kotlin.concurrent.thread
import kotlinx.coroutines.channels.Channel

class PhoneMicrophone(private val context: Context) : Microphone {
    override fun open(onLevel: (Float) -> Unit): Recording {
        if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            throw DictationException(Problem.MicrophoneDenied)
        }
        val record = try {
            create()
        } catch (e: UnsupportedOperationException) {
            throw DictationException(Problem.MicrophoneBusy, e)
        } catch (e: SecurityException) {
            throw DictationException(Problem.MicrophoneDenied, e)
        }
        try {
            check(record.state == AudioRecord.STATE_INITIALIZED)
            record.startRecording()
            check(record.recordingState == AudioRecord.RECORDSTATE_RECORDING)
        } catch (e: IllegalStateException) {
            record.release()
            throw DictationException(Problem.MicrophoneBusy, e)
        }
        return PhoneRecording(context, record, onLevel)
    }

    // `open` has checked the permission.
    @Suppress("MissingPermission")
    private fun create(): AudioRecord {
        val smallest = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        return AudioRecord.Builder()
            // Without the changes to the sound that are made for phone calls.
            .setAudioSource(MediaRecorder.AudioSource.VOICE_RECOGNITION)
            .setAudioFormat(
                AudioFormat.Builder()
                    .setSampleRate(RATE)
                    .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .build(),
            )
            // One second: nothing is lost if the phone is busy for a moment.
            .setBufferSizeInBytes(maxOf(smallest, RATE * 2))
            .build()
    }

    private companion object {
        /** Every Android phone converts to the rate that is asked for. */
        const val RATE = 16_000
    }
}

private class PhoneRecording(
    context: Context,
    private val record: AudioRecord,
    private val onLevel: (Float) -> Unit,
) : Recording {
    override val audio = Channel<ByteArray>(Channel.UNLIMITED)

    private val audioManager = context.getSystemService(AudioManager::class.java)

    @Volatile
    private var stopped = false

    @Volatile
    private var heardSound = false

    /**
     * Android does not report an error when it takes the microphone away, for example during a call: it delivers
     * silence. This is how to find out.
     */
    private val silencing = object : AudioManager.AudioRecordingCallback() {
        override fun onRecordingConfigChanged(configs: List<AudioRecordingConfiguration>) {
            if (configs.any { it.clientAudioSessionId == record.audioSessionId && it.isClientSilenced }) lose()
        }
    }

    init {
        audioManager.registerAudioRecordingCallback(silencing, null)
        thread(name = "microphone") { read() }
    }

    override fun stop() {
        stopped = true
    }

    private fun lose() {
        // What was said before is worth keeping.
        if (!heardSound) audio.close(DictationException(Problem.MicrophoneBusy))
        stop()
    }

    private fun read() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        val buffer = ByteArray(CHUNK)
        try {
            while (!stopped) {
                val count = record.read(buffer, 0, buffer.size)
                // The microphone is gone.
                if (count < 0) break
                val pcm = buffer.copyOf(count)
                val level = loudness(pcm)
                if (level > 0) heardSound = true
                audio.trySend(pcm)
                onLevel(level)
            }
        } finally {
            audioManager.unregisterAudioRecordingCallback(silencing)
            try {
                record.stop()
            } catch (_: IllegalStateException) {
                // It has stopped by itself.
            }
            record.release()
            audio.close()
        }
    }

    private companion object {
        /** A twentieth of a second. */
        const val CHUNK = 1600
    }
}
