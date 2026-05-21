package io.dolphin.runtime.hardware

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.widget.Toast
import androidx.core.content.ContextCompat

/**
 * ⚙️ DolphinHardwareBridge
 *
 * Central dispatcher for all hardware actions triggered from the JS/UI side.
 * All actions use the format "hw:<module>:<operation>".
 *
 * Supported modules:
 *   flashlight  — on, off, toggle
 *   haptic      — light, medium, heavy, pattern
 *   audio       — play, stop, pause, resume, volume
 *   ringtone    — play, stop, dialtone
 *   mic         — start, stop
 *   camera      — open, photo, video
 *   battery     — status, level, charging
 *   network     — status, wifi, cellular, type
 *   bluetooth   — status, enable, disable, scan, connect
 *   nfc         — status, read, write
 *   location    — start, stop, once, status
 *   sensor      — accel:start, accel:stop, gyro:start, gyro:stop, mag:start, mag:stop, all:stop
 *   contacts    — list, search
 *   clipboard   — copy, paste, clear
 *   log         — status (full system status dump)
 */
object DolphinHardwareBridge {
    private const val TAG = "DolphinHardwareBridge"

    // ──────────────────────────────────────────────────────────────
    // Action → callback mapping for results that need to go back to JS
    // ──────────────────────────────────────────────────────────────
    private val resultCallbacks = mutableMapOf<String, (Any?) -> Unit>()

    fun setResultCallback(action: String, cb: (Any?) -> Unit) {
        resultCallbacks[action] = cb
    }

    private fun sendResult(action: String, result: Any?) {
        resultCallbacks[action]?.invoke(result)
    }

    // ──────────────────────────────────────────────────────────────
    // Main dispatcher
    // ──────────────────────────────────────────────────────────────
    fun handleHardwareAction(ctx: Context, action: String, value: Any? = null): Boolean {
        if (!action.startsWith("hw:")) return false

        Log.d(TAG, "⚙️ Hardware Action: $action | value=$value")

        return try {
            dispatch(ctx, action, value)
            true
        } catch (e: SecurityException) {
            Log.e(TAG, "Permission denied for action: $action", e)
            toast(ctx, "❌ Permission denied: ${e.message}")
            false
        } catch (e: Exception) {
            Log.e(TAG, "Error handling action: $action", e)
            toast(ctx, "❌ Error: ${e.message}")
            false
        }
    }

    private fun dispatch(ctx: Context, action: String, value: Any?) {
        when {

            // ══════════════════════════════════════════════════
            // 🔦 Flashlight
            // ══════════════════════════════════════════════════
            action == "hw:flashlight:on"     -> DolphinFlashlight.setFlashlight(ctx, true)
            action == "hw:flashlight:off"    -> DolphinFlashlight.setFlashlight(ctx, false)
            action == "hw:flashlight:toggle" -> {
                // Toggle: try on first, then off — caller should track state
                DolphinFlashlight.setFlashlight(ctx, true)
            }

            // ══════════════════════════════════════════════════
            // 📳 Haptics
            // ══════════════════════════════════════════════════
            action == "hw:haptic:light"   -> DolphinHaptics.vibrate(ctx, "light")
            action == "hw:haptic:medium"  -> DolphinHaptics.vibrate(ctx, "medium")
            action == "hw:haptic:heavy"   -> DolphinHaptics.vibrate(ctx, "heavy")
            action == "hw:haptic:pattern" -> {
                val ms = (value as? Number)?.toLong() ?: 100L
                DolphinHaptics.vibratePattern(ctx, longArrayOf(0L, ms, 50L, ms))
            }
            action == "hw:haptic:click"   -> DolphinHaptics.vibrate(ctx, "light")
            action == "hw:haptic:success" -> DolphinHaptics.vibratePattern(ctx, longArrayOf(0L, 40L, 30L, 80L))
            action == "hw:haptic:error"   -> DolphinHaptics.vibratePattern(ctx, longArrayOf(0L, 80L, 40L, 80L, 40L, 80L))

            // ══════════════════════════════════════════════════
            // 🔔 Ringtone / Dial tones
            // ══════════════════════════════════════════════════
            action == "hw:ringtone:play"  -> DolphinRingtone.playSystemTone(ctx)
            action == "hw:ringtone:stop"  -> DolphinRingtone.stopSystemTone()
            action == "hw:ringtone:alarm" -> DolphinRingtone.playAlarmTone(ctx)
            action == "hw:dialtone"       -> {
                val tone = (value as? Number)?.toInt() ?: 1
                DolphinRingtone.playDialTone(tone, 200)
                Thread {
                    Thread.sleep(300)
                    DolphinRingtone.releaseDialTone()
                }.start()
            }

            // ══════════════════════════════════════════════════
            // 🎵 Audio
            // ══════════════════════════════════════════════════
            action == "hw:audio:play" -> {
                val url = value?.toString() ?: ""
                if (url.isNotEmpty()) DolphinAudio.playSound(ctx, url)
            }
            action == "hw:audio:stop"   -> DolphinAudio.stopSound()
            action == "hw:audio:pause"  -> DolphinAudio.pauseSound()
            action == "hw:audio:resume" -> DolphinAudio.resumeSound()
            action == "hw:audio:volume" -> {
                val vol = (value as? Number)?.toFloat() ?: 0.8f
                DolphinAudio.setVolume(vol)
            }

            // ══════════════════════════════════════════════════
            // 🎙️ Microphone / Recording
            // ══════════════════════════════════════════════════
            action == "hw:mic:start" -> {
                val path = (value as? String) ?: (ctx.cacheDir.absolutePath + "/dolphin_rec_${System.currentTimeMillis()}.mp4")
                DolphinMic.startRecording(path)
                toast(ctx, "🎙️ Recording started…")
                sendResult(action, mapOf("path" to path, "status" to "recording"))
            }
            action == "hw:mic:stop" -> {
                val savedPath = DolphinMic.stopRecording()
                toast(ctx, "🎙️ Recording saved!")
                sendResult(action, mapOf("path" to savedPath, "status" to "saved"))
            }
            action == "hw:mic:cancel" -> {
                DolphinMic.cancelRecording()
                toast(ctx, "🎙️ Recording cancelled")
            }

            // ══════════════════════════════════════════════════
            // 📷 Camera
            // ══════════════════════════════════════════════════
            action == "hw:camera:open"  -> DolphinCamera.openCamera(ctx)
            action == "hw:camera:photo" -> DolphinCamera.openCamera(ctx)
            action == "hw:camera:video" -> DolphinCamera.openVideoCamera(ctx)
            action == "hw:camera:front" -> DolphinCamera.openFrontCamera(ctx)
            action == "hw:camera:scan"  -> DolphinCamera.openQRScanner(ctx)

            // ══════════════════════════════════════════════════
            // 🔋 Battery
            // ══════════════════════════════════════════════════
            action == "hw:battery:status" || action == "hw:battery:level" -> {
                val level     = DolphinBattery.getBatteryLevel(ctx)
                val charging  = DolphinBattery.isCharging(ctx)
                val health    = DolphinBattery.getBatteryHealth(ctx)
                val result    = mapOf(
                    "level"    to level,
                    "charging" to charging,
                    "health"   to health,
                    "low"      to (level < 20)
                )
                Log.i(TAG, "🔋 Battery: $result")
                sendResult(action, result)
                toast(ctx, "🔋 ${level.toInt()}% ${if (charging) "⚡ Charging" else ""}")
            }

            // ══════════════════════════════════════════════════
            // 🌐 Network
            // ══════════════════════════════════════════════════
            action == "hw:network:status" -> {
                val connected = DolphinNetwork.isConnected(ctx)
                val wifi      = DolphinNetwork.isWifiConnected(ctx)
                val cellular  = DolphinNetwork.isCellularConnected(ctx)
                val result    = mapOf(
                    "connected" to connected,
                    "wifi"      to wifi,
                    "cellular"  to cellular,
                    "type"      to if (wifi) "wifi" else if (cellular) "cellular" else "none"
                )
                sendResult(action, result)
            }
            action == "hw:network:wifi"     -> sendResult(action, DolphinNetwork.isWifiConnected(ctx))
            action == "hw:network:cellular" -> sendResult(action, DolphinNetwork.isCellularConnected(ctx))

            // ══════════════════════════════════════════════════
            // 📡 Bluetooth
            // ══════════════════════════════════════════════════
            action == "hw:bluetooth:status" -> {
                val enabled = DolphinBluetooth.isEnabled(ctx)
                val paired  = DolphinBluetooth.getPairedDevices(ctx)
                val result  = mapOf("enabled" to enabled, "pairedCount" to paired.size, "paired" to paired)
                sendResult(action, result)
                toast(ctx, "📡 Bluetooth: ${if (enabled) "ON" else "OFF"} | Paired: ${paired.size}")
            }
            action == "hw:bluetooth:enable"  -> DolphinBluetooth.requestEnable(ctx)
            action == "hw:bluetooth:disable" -> DolphinBluetooth.disable(ctx)
            action == "hw:bluetooth:scan"    -> {
                DolphinBluetooth.startDiscovery(ctx)
                toast(ctx, "📡 BT Scanning…")
            }
            action == "hw:bluetooth:stop"    -> DolphinBluetooth.stopDiscovery(ctx)
            action == "hw:bluetooth:connect" -> {
                val address = value?.toString() ?: ""
                if (address.isNotEmpty()) {
                    val ok = DolphinBluetooth.connectToDevice(ctx, address)
                    sendResult(action, mapOf("address" to address, "connected" to ok))
                }
            }

            // ══════════════════════════════════════════════════
            // 💳 NFC
            // ══════════════════════════════════════════════════
            action == "hw:nfc:status" -> {
                val supported = DolphinNFC.isSupported(ctx)
                val enabled   = DolphinNFC.isEnabled(ctx)
                val result    = mapOf("supported" to supported, "enabled" to enabled)
                sendResult(action, result)
                toast(ctx, "💳 NFC: ${if (!supported) "Not supported" else if (enabled) "Enabled" else "Disabled"}")
            }
            action == "hw:nfc:read"  -> {
                if (DolphinNFC.isEnabled(ctx)) {
                    toast(ctx, "💳 Hold device near NFC tag…")
                    DolphinNFC.startReadMode(ctx)
                } else {
                    toast(ctx, "❌ NFC is not enabled")
                }
            }
            action == "hw:nfc:write" -> {
                val payload = value?.toString() ?: ""
                if (payload.isNotEmpty() && DolphinNFC.isEnabled(ctx)) {
                    toast(ctx, "💳 Hold device near NFC tag to write…")
                    DolphinNFC.startWriteMode(ctx, payload)
                }
            }
            action == "hw:nfc:stop"  -> DolphinNFC.stopMode(ctx)

            // ══════════════════════════════════════════════════
            // 📍 Location / GPS
            // ══════════════════════════════════════════════════
            action == "hw:location:start" -> {
                val hasPermission = ContextCompat.checkSelfPermission(
                    ctx, Manifest.permission.ACCESS_FINE_LOCATION
                ) == PackageManager.PERMISSION_GRANTED
                if (hasPermission) {
                    DolphinLocation.startTracking(ctx) { lat, lng, acc ->
                        sendResult(action, mapOf("lat" to lat, "lng" to lng, "accuracy" to acc))
                    }
                    toast(ctx, "📍 GPS started")
                } else {
                    toast(ctx, "❌ Location permission required")
                    sendResult(action, mapOf("error" to "permission_denied"))
                }
            }
            action == "hw:location:stop" -> {
                DolphinLocation.stopTracking()
                toast(ctx, "📍 GPS stopped")
            }
            action == "hw:location:once" -> {
                val hasPermission = ContextCompat.checkSelfPermission(
                    ctx, Manifest.permission.ACCESS_FINE_LOCATION
                ) == PackageManager.PERMISSION_GRANTED
                if (hasPermission) {
                    DolphinLocation.getLastLocation(ctx) { lat, lng, acc ->
                        sendResult(action, mapOf("lat" to lat, "lng" to lng, "accuracy" to acc))
                    }
                } else {
                    toast(ctx, "❌ Location permission required")
                    sendResult(action, mapOf("error" to "permission_denied"))
                }
            }
            action == "hw:location:status" -> {
                val hasPermission = ContextCompat.checkSelfPermission(
                    ctx, Manifest.permission.ACCESS_FINE_LOCATION
                ) == PackageManager.PERMISSION_GRANTED
                sendResult(action, mapOf(
                    "permission" to hasPermission,
                    "tracking"   to DolphinLocation.isTracking()
                ))
            }

            // ══════════════════════════════════════════════════
            // 📊 Sensors (Accelerometer, Gyroscope, Magnetometer)
            // ══════════════════════════════════════════════════
            action == "hw:sensor:accel:start" -> {
                DolphinSensors.startAccelerometer(ctx) { x, y, z ->
                    sendResult(action, mapOf("x" to x, "y" to y, "z" to z, "type" to "accelerometer"))
                }
                toast(ctx, "📊 Accelerometer started")
            }
            action == "hw:sensor:accel:stop"  -> {
                DolphinSensors.stopAccelerometer()
                toast(ctx, "📊 Accelerometer stopped")
            }
            action == "hw:sensor:gyro:start"  -> {
                DolphinSensors.startGyroscope(ctx) { x, y, z ->
                    sendResult(action, mapOf("x" to x, "y" to y, "z" to z, "type" to "gyroscope"))
                }
                toast(ctx, "📊 Gyroscope started")
            }
            action == "hw:sensor:gyro:stop"   -> DolphinSensors.stopGyroscope()
            action == "hw:sensor:mag:start"   -> {
                DolphinSensors.startMagnetometer(ctx) { x, y, z ->
                    sendResult(action, mapOf("x" to x, "y" to y, "z" to z, "type" to "magnetometer"))
                }
                toast(ctx, "🧲 Magnetometer started")
            }
            action == "hw:sensor:mag:stop"    -> DolphinSensors.stopMagnetometer()
            action == "hw:sensor:all:stop"    -> {
                DolphinSensors.stopAll()
                toast(ctx, "📊 All sensors stopped")
            }
            action == "hw:sensor:shake:detect" -> {
                DolphinSensors.detectShake(ctx) { intensity ->
                    sendResult(action, mapOf("type" to "shake", "intensity" to intensity))
                }
            }

            // ══════════════════════════════════════════════════
            // 👤 Contacts
            // ══════════════════════════════════════════════════
            action == "hw:contacts:list" -> {
                val hasPermission = ContextCompat.checkSelfPermission(
                    ctx, Manifest.permission.READ_CONTACTS
                ) == PackageManager.PERMISSION_GRANTED
                if (hasPermission) {
                    val limit   = (value as? Number)?.toInt() ?: 50
                    val contacts = DolphinContacts.getContacts(ctx).take(limit)
                    sendResult(action, contacts)
                } else {
                    toast(ctx, "❌ Contacts permission required")
                    sendResult(action, mapOf("error" to "permission_denied"))
                }
            }
            action == "hw:contacts:search" -> {
                val query = value?.toString() ?: ""
                val hasPermission = ContextCompat.checkSelfPermission(
                    ctx, Manifest.permission.READ_CONTACTS
                ) == PackageManager.PERMISSION_GRANTED
                if (hasPermission && query.isNotEmpty()) {
                    val results = DolphinContacts.searchContacts(ctx, query)
                    sendResult(action, results)
                } else {
                    sendResult(action, emptyList<Any>())
                }
            }
            action == "hw:contacts:count" -> {
                val hasPermission = ContextCompat.checkSelfPermission(
                    ctx, Manifest.permission.READ_CONTACTS
                ) == PackageManager.PERMISSION_GRANTED
                if (hasPermission) {
                    val count = DolphinContacts.getContacts(ctx).size
                    sendResult(action, count)
                } else {
                    sendResult(action, -1)
                }
            }

            // ══════════════════════════════════════════════════
            // 📋 Clipboard
            // ══════════════════════════════════════════════════
            action == "hw:clipboard:copy" -> {
                val text = value?.toString() ?: ""
                val clipboard = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                clipboard.setPrimaryClip(android.content.ClipData.newPlainText("DolphinCopy", text))
                toast(ctx, "📋 Copied!")
                sendResult(action, mapOf("success" to true, "text" to text))
            }
            action == "hw:clipboard:paste" -> {
                val clipboard = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                val text = clipboard.primaryClip?.getItemAt(0)?.text?.toString() ?: ""
                sendResult(action, mapOf("text" to text))
            }
            action == "hw:clipboard:clear" -> {
                val clipboard = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                clipboard.setPrimaryClip(android.content.ClipData.newPlainText("", ""))
                sendResult(action, mapOf("success" to true))
            }

            // ══════════════════════════════════════════════════
            // 📊 Full System Status
            // ══════════════════════════════════════════════════
            action == "hw:log:status" -> {
                val battery    = DolphinBattery.getBatteryLevel(ctx)
                val charging   = DolphinBattery.isCharging(ctx)
                val net        = DolphinNetwork.isConnected(ctx)
                val wifi       = DolphinNetwork.isWifiConnected(ctx)
                val nfc        = DolphinNFC.isSupported(ctx)
                val nfcEnabled = DolphinNFC.isEnabled(ctx)
                val bt         = DolphinBluetooth.isEnabled(ctx)

                val status = """
🔋 Battery: ${battery.toInt()}% ${if (charging) "(Charging ⚡)" else ""}
🌐 Internet: ${if (net) "Connected" else "Disconnected"}
📶 WiFi: ${if (wifi) "ON" else "OFF"}
💳 NFC: ${if (!nfc) "Not supported" else if (nfcEnabled) "Enabled" else "Disabled"}
📡 Bluetooth: ${if (bt) "ON" else "OFF"}
                """.trim()

                Log.i(TAG, "📊 System Status:\n$status")
                toast(ctx, status)

                sendResult(action, mapOf(
                    "battery" to battery, "charging" to charging,
                    "network" to net, "wifi" to wifi,
                    "nfc" to nfc, "nfcEnabled" to nfcEnabled,
                    "bluetooth" to bt
                ))
            }

            // ══════════════════════════════════════════════════
            // Toast (debug/UI feedback)
            // ══════════════════════════════════════════════════
            action == "hw:toast" -> {
                toast(ctx, value?.toString() ?: "")
            }

            else -> {
                Log.w(TAG, "⚠️ Unknown hardware action: $action")
                throw IllegalArgumentException("Unknown hardware action: $action")
            }
        }
    }

    // ──────────────────────────────────────────────────────────────
    // Helper
    // ──────────────────────────────────────────────────────────────
    private fun toast(ctx: Context, msg: String) {
        try {
            Handler(Looper.getMainLooper()).post {
                Toast.makeText(ctx, msg, Toast.LENGTH_LONG).show()
            }
        } catch (e: Exception) {
            Log.e(TAG, "Toast failed", e)
        }
    }

    /** Returns all supported action strings — useful for introspection / testing. */
    fun getSupportedActions(): List<String> = listOf(
        "hw:flashlight:on", "hw:flashlight:off", "hw:flashlight:toggle",
        "hw:haptic:light", "hw:haptic:medium", "hw:haptic:heavy", "hw:haptic:pattern",
        "hw:haptic:click", "hw:haptic:success", "hw:haptic:error",
        "hw:ringtone:play", "hw:ringtone:stop", "hw:ringtone:alarm", "hw:dialtone",
        "hw:audio:play", "hw:audio:stop", "hw:audio:pause", "hw:audio:resume", "hw:audio:volume",
        "hw:mic:start", "hw:mic:stop", "hw:mic:cancel",
        "hw:camera:open", "hw:camera:photo", "hw:camera:video", "hw:camera:front", "hw:camera:scan",
        "hw:battery:status", "hw:battery:level",
        "hw:network:status", "hw:network:wifi", "hw:network:cellular",
        "hw:bluetooth:status", "hw:bluetooth:enable", "hw:bluetooth:disable",
        "hw:bluetooth:scan", "hw:bluetooth:stop", "hw:bluetooth:connect",
        "hw:nfc:status", "hw:nfc:read", "hw:nfc:write", "hw:nfc:stop",
        "hw:location:start", "hw:location:stop", "hw:location:once", "hw:location:status",
        "hw:sensor:accel:start", "hw:sensor:accel:stop",
        "hw:sensor:gyro:start", "hw:sensor:gyro:stop",
        "hw:sensor:mag:start", "hw:sensor:mag:stop",
        "hw:sensor:all:stop", "hw:sensor:shake:detect",
        "hw:contacts:list", "hw:contacts:search", "hw:contacts:count",
        "hw:clipboard:copy", "hw:clipboard:paste", "hw:clipboard:clear",
        "hw:log:status", "hw:toast"
    )
}
