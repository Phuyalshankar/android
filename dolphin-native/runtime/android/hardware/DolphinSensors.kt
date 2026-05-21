package io.dolphin.runtime.hardware

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.util.Log
import kotlin.math.sqrt

/**
 * 📊 DolphinSensors
 *
 * Full sensor suite:
 *   - Accelerometer (TYPE_ACCELEROMETER)
 *   - Gyroscope     (TYPE_GYROSCOPE)
 *   - Magnetometer  (TYPE_MAGNETIC_FIELD)
 *   - Shake detection (derived from accelerometer)
 */
object DolphinSensors {
    private const val TAG = "DolphinSensors"

    private var sensorManager: SensorManager? = null

    private var accelListener:  SensorEventListener? = null
    private var gyroListener:   SensorEventListener? = null
    private var magListener:    SensorEventListener? = null
    private var shakeListener:  SensorEventListener? = null

    // Shake detection thresholds
    private const val SHAKE_THRESHOLD_G  = 2.7f
    private const val SHAKE_WAIT_TIME_MS = 500L
    private var lastShakeTime = 0L

    // ── Helpers ───────────────────────────────────────────────────

    private fun getSensorManager(ctx: Context): SensorManager {
        if (sensorManager == null) {
            sensorManager = ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        }
        return sensorManager!!
    }

    private fun makeListener(callback: (Float, Float, Float) -> Unit): SensorEventListener =
        object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent?) {
                event?.values?.let { callback(it[0], it[1], it[2]) }
            }
            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
        }

    // ── Accelerometer ─────────────────────────────────────────────

    fun startAccelerometer(ctx: Context, onData: (Float, Float, Float) -> Unit) {
        val sm     = getSensorManager(ctx)
        val sensor = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        if (sensor == null) { Log.e(TAG, "Accelerometer not available"); return }

        stopAccelerometer()
        accelListener = makeListener(onData)
        sm.registerListener(accelListener, sensor, SensorManager.SENSOR_DELAY_NORMAL)
        Log.d(TAG, "Accelerometer started")
    }

    fun stopAccelerometer() {
        accelListener?.let {
            sensorManager?.unregisterListener(it)
            accelListener = null
            Log.d(TAG, "Accelerometer stopped")
        }
    }

    // ── Gyroscope ─────────────────────────────────────────────────

    fun startGyroscope(ctx: Context, onData: (Float, Float, Float) -> Unit) {
        val sm     = getSensorManager(ctx)
        val sensor = sm.getDefaultSensor(Sensor.TYPE_GYROSCOPE)
        if (sensor == null) { Log.e(TAG, "Gyroscope not available"); return }

        stopGyroscope()
        gyroListener = makeListener(onData)
        sm.registerListener(gyroListener, sensor, SensorManager.SENSOR_DELAY_NORMAL)
        Log.d(TAG, "Gyroscope started")
    }

    fun stopGyroscope() {
        gyroListener?.let {
            sensorManager?.unregisterListener(it)
            gyroListener = null
            Log.d(TAG, "Gyroscope stopped")
        }
    }

    // ── Magnetometer ──────────────────────────────────────────────

    fun startMagnetometer(ctx: Context, onData: (Float, Float, Float) -> Unit) {
        val sm     = getSensorManager(ctx)
        val sensor = sm.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD)
        if (sensor == null) { Log.e(TAG, "Magnetometer not available"); return }

        stopMagnetometer()
        magListener = makeListener(onData)
        sm.registerListener(magListener, sensor, SensorManager.SENSOR_DELAY_NORMAL)
        Log.d(TAG, "Magnetometer started")
    }

    fun stopMagnetometer() {
        magListener?.let {
            sensorManager?.unregisterListener(it)
            magListener = null
            Log.d(TAG, "Magnetometer stopped")
        }
    }

    // ── Shake Detection ───────────────────────────────────────────

    fun detectShake(ctx: Context, onShake: (Float) -> Unit) {
        val sm     = getSensorManager(ctx)
        val sensor = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        if (sensor == null) { Log.e(TAG, "Accelerometer needed for shake detection"); return }

        shakeListener?.let { sensorManager?.unregisterListener(it) }

        shakeListener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent?) {
                event ?: return
                val x = event.values[0] / SensorManager.GRAVITY_EARTH
                val y = event.values[1] / SensorManager.GRAVITY_EARTH
                val z = event.values[2] / SensorManager.GRAVITY_EARTH
                val gForce = sqrt((x * x + y * y + z * z).toDouble()).toFloat()

                if (gForce > SHAKE_THRESHOLD_G) {
                    val now = System.currentTimeMillis()
                    if (now - lastShakeTime > SHAKE_WAIT_TIME_MS) {
                        lastShakeTime = now
                        Log.d(TAG, "Shake detected! gForce=$gForce")
                        onShake(gForce)
                    }
                }
            }
            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
        }

        sm.registerListener(shakeListener, sensor, SensorManager.SENSOR_DELAY_GAME)
        Log.d(TAG, "Shake detection started")
    }

    fun stopShakeDetection() {
        shakeListener?.let {
            sensorManager?.unregisterListener(it)
            shakeListener = null
            Log.d(TAG, "Shake detection stopped")
        }
    }

    // ── Stop All ──────────────────────────────────────────────────

    fun stopAll() {
        stopAccelerometer()
        stopGyroscope()
        stopMagnetometer()
        stopShakeDetection()
        Log.d(TAG, "All sensors stopped")
    }

    // ── List Available Sensors ────────────────────────────────────

    fun getAvailableSensors(ctx: Context): List<Map<String, String>> {
        val sm = getSensorManager(ctx)
        return sm.getSensorList(Sensor.TYPE_ALL).map { sensor ->
            mapOf(
                "name"   to sensor.name,
                "type"   to sensor.type.toString(),
                "vendor" to sensor.vendor,
                "power"  to sensor.power.toString()
            )
        }
    }
}
