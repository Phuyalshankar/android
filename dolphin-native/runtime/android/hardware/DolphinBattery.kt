package io.dolphin.runtime.hardware

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.util.Log

/**
 * 🔋 DolphinBattery
 *
 * Read battery state: level, charging, health, temperature, voltage.
 */
object DolphinBattery {
    private const val TAG = "DolphinBattery"

    private fun getBatteryIntent(ctx: Context): Intent? {
        return try {
            IntentFilter(Intent.ACTION_BATTERY_CHANGED).let { ctx.registerReceiver(null, it) }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to register battery receiver", e)
            null
        }
    }

    fun getBatteryLevel(ctx: Context): Float {
        return try {
            val intent = getBatteryIntent(ctx) ?: return -1f
            val level  = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale  = intent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
            if (level == -1 || scale == -1) -1f
            else level * 100f / scale
        } catch (e: Exception) {
            Log.e(TAG, "Failed to get battery level", e)
            -1f
        }
    }

    fun isCharging(ctx: Context): Boolean {
        return try {
            val intent = getBatteryIntent(ctx) ?: return false
            val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            status == BatteryManager.BATTERY_STATUS_CHARGING ||
            status == BatteryManager.BATTERY_STATUS_FULL
        } catch (e: Exception) {
            Log.e(TAG, "Failed to check charging state", e)
            false
        }
    }

    fun isCharingFull(ctx: Context): Boolean {
        return try {
            val intent = getBatteryIntent(ctx) ?: return false
            intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1) == BatteryManager.BATTERY_STATUS_FULL
        } catch (e: Exception) { false }
    }

    /**
     * Battery health as a string.
     * Returns: "good" | "overheat" | "dead" | "over_voltage" | "cold" | "unspecified_failure" | "unknown"
     */
    fun getBatteryHealth(ctx: Context): String {
        return try {
            val intent = getBatteryIntent(ctx) ?: return "unknown"
            when (intent.getIntExtra(BatteryManager.EXTRA_HEALTH, BatteryManager.BATTERY_HEALTH_UNKNOWN)) {
                BatteryManager.BATTERY_HEALTH_GOOD                -> "good"
                BatteryManager.BATTERY_HEALTH_OVERHEAT            -> "overheat"
                BatteryManager.BATTERY_HEALTH_DEAD                -> "dead"
                BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE        -> "over_voltage"
                BatteryManager.BATTERY_HEALTH_COLD                -> "cold"
                BatteryManager.BATTERY_HEALTH_UNSPECIFIED_FAILURE -> "unspecified_failure"
                else                                              -> "unknown"
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to get battery health", e)
            "unknown"
        }
    }

    /**
     * Battery temperature in Celsius.
     */
    fun getTemperature(ctx: Context): Float {
        return try {
            val intent = getBatteryIntent(ctx) ?: return -1f
            intent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, -1) / 10f
        } catch (e: Exception) {
            Log.e(TAG, "Failed to get battery temperature", e)
            -1f
        }
    }

    /**
     * Battery voltage in millivolts.
     */
    fun getVoltage(ctx: Context): Int {
        return try {
            val intent = getBatteryIntent(ctx) ?: return -1
            intent.getIntExtra(BatteryManager.EXTRA_VOLTAGE, -1)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to get battery voltage", e)
            -1
        }
    }

    /**
     * Charging plug type: "ac" | "usb" | "wireless" | "none"
     */
    fun getPlugType(ctx: Context): String {
        return try {
            val intent = getBatteryIntent(ctx) ?: return "none"
            when (intent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)) {
                BatteryManager.BATTERY_PLUGGED_AC       -> "ac"
                BatteryManager.BATTERY_PLUGGED_USB      -> "usb"
                BatteryManager.BATTERY_PLUGGED_WIRELESS -> "wireless"
                else                                     -> "none"
            }
        } catch (e: Exception) { "none" }
    }

    /**
     * Full battery snapshot.
     */
    fun getFullStatus(ctx: Context): Map<String, Any> {
        return mapOf(
            "level"       to getBatteryLevel(ctx),
            "charging"    to isCharging(ctx),
            "full"        to isCharingFull(ctx),
            "health"      to getBatteryHealth(ctx),
            "temperature" to getTemperature(ctx),
            "voltage"     to getVoltage(ctx),
            "plugType"    to getPlugType(ctx),
            "low"         to (getBatteryLevel(ctx) < 20f)
        )
    }
}
