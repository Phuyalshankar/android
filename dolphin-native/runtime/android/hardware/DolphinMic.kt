package io.dolphin.runtime.hardware

import android.media.MediaRecorder
import android.os.Build
import android.util.Log
import java.io.File

/**
 * 🎙️ DolphinMic
 *
 * Audio recording via device microphone.
 * Output: AAC-encoded MPEG-4 file.
 *
 * Required permission: RECORD_AUDIO
 */
object DolphinMic {
    private const val TAG = "DolphinMic"

    private var recorder:    MediaRecorder? = null
    private var outputPath:  String         = ""
    private var isRecording: Boolean        = false

    // ── Recording ─────────────────────────────────────────────────

    fun startRecording(path: String) {
        if (isRecording) {
            Log.w(TAG, "Already recording — stop first")
            return
        }

        try {
            outputPath = path

            recorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(null)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }

            recorder!!.apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioSamplingRate(44100)
                setAudioEncodingBitRate(128000)
                setOutputFile(path)
                prepare()
                start()
            }

            isRecording = true
            Log.d(TAG, "Recording started: $path")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start recording", e)
            recorder?.release()
            recorder = null
            isRecording = false
        }
    }

    /**
     * Stop recording and return the output file path.
     */
    fun stopRecording(): String {
        return try {
            recorder?.apply {
                stop()
                release()
            }
            recorder    = null
            isRecording = false
            Log.d(TAG, "Recording stopped: $outputPath")
            outputPath
        } catch (e: Exception) {
            Log.e(TAG, "Failed to stop recording", e)
            recorder?.release()
            recorder    = null
            isRecording = false
            outputPath
        }
    }

    /**
     * Cancel recording and delete the incomplete file.
     */
    fun cancelRecording() {
        try {
            recorder?.apply {
                stop()
                release()
            }
        } catch (_: Exception) {
            recorder?.release()
        } finally {
            recorder    = null
            isRecording = false

            if (outputPath.isNotEmpty()) {
                try {
                    File(outputPath).delete()
                } catch (_: Exception) {}
            }
            outputPath = ""
            Log.d(TAG, "Recording cancelled and file deleted")
        }
    }

    // ── State ─────────────────────────────────────────────────────

    fun isRecording(): Boolean = isRecording
    fun getOutputPath(): String = outputPath

    /**
     * Current peak amplitude (0–32767). Useful for VU meter.
     */
    fun getAmplitude(): Int = try {
        recorder?.maxAmplitude ?: 0
    } catch (e: Exception) { 0 }
}
