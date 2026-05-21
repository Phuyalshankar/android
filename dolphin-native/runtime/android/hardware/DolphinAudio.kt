package io.dolphin.runtime.hardware

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.util.Log

/**
 * 🎵 DolphinAudio
 *
 * Audio playback with full MediaPlayer lifecycle management.
 * Supports URLs and local file paths.
 */
object DolphinAudio {
    private const val TAG = "DolphinAudio"

    private var mediaPlayer: MediaPlayer? = null
    private var isPaused    = false
    private var currentPath = ""

    // ── Playback ──────────────────────────────────────────────────

    fun playSound(ctx: Context, urlOrPath: String) {
        try {
            stopSound()
            currentPath = urlOrPath
            isPaused    = false

            mediaPlayer = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .build()
                )
                setDataSource(urlOrPath)
                setOnCompletionListener {
                    Log.d(TAG, "Playback complete: $urlOrPath")
                    release()
                    mediaPlayer = null
                }
                setOnErrorListener { _, what, extra ->
                    Log.e(TAG, "MediaPlayer error: what=$what extra=$extra")
                    false
                }
                prepare()
                start()
            }
            Log.d(TAG, "Playing: $urlOrPath")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to play audio: $urlOrPath", e)
        }
    }

    fun stopSound() {
        try {
            mediaPlayer?.let {
                if (it.isPlaying || isPaused) it.stop()
                it.release()
            }
            mediaPlayer = null
            isPaused    = false
            Log.d(TAG, "Audio stopped")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to stop audio", e)
        }
    }

    fun pauseSound() {
        try {
            mediaPlayer?.let {
                if (it.isPlaying) {
                    it.pause()
                    isPaused = true
                    Log.d(TAG, "Audio paused")
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to pause audio", e)
        }
    }

    fun resumeSound() {
        try {
            mediaPlayer?.let {
                if (isPaused) {
                    it.start()
                    isPaused = false
                    Log.d(TAG, "Audio resumed")
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to resume audio", e)
        }
    }

    // ── Volume ────────────────────────────────────────────────────

    /**
     * Set system media volume.
     * @param level Float 0.0–1.0
     */
    fun setVolume(level: Float) {
        try {
            val vol = level.coerceIn(0f, 1f)
            mediaPlayer?.setVolume(vol, vol)
            Log.d(TAG, "Volume set to $vol")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to set volume", e)
        }
    }

    /**
     * Set system stream volume (AudioManager level).
     * @param level Int 0–maxVolume
     */
    fun setSystemVolume(ctx: Context, level: Int) {
        try {
            val am  = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            am.setStreamVolume(AudioManager.STREAM_MUSIC, level.coerceIn(0, max), 0)
            Log.d(TAG, "System volume set to $level / $max")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to set system volume", e)
        }
    }

    fun getSystemVolume(ctx: Context): Map<String, Int> {
        return try {
            val am  = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val cur = am.getStreamVolume(AudioManager.STREAM_MUSIC)
            val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            mapOf("current" to cur, "max" to max)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to get system volume", e)
            mapOf("current" to 0, "max" to 15)
        }
    }

    // ── State ─────────────────────────────────────────────────────

    fun isPlaying(): Boolean = mediaPlayer?.isPlaying == true
    fun isPaused(): Boolean  = isPaused
    fun getCurrentPath(): String = currentPath

    fun seek(positionMs: Int) {
        try {
            mediaPlayer?.seekTo(positionMs)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to seek", e)
        }
    }

    fun getDuration(): Int = try { mediaPlayer?.duration ?: 0 } catch (e: Exception) { 0 }
    fun getPosition(): Int = try { mediaPlayer?.currentPosition ?: 0 } catch (e: Exception) { 0 }
}
