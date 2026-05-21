package io.dolphin.runtime.hardware

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.util.Log
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import io.dolphin.runtime.DolphinStateEngine

/**
 * 📍 DolphinLocation
 *
 * GPS / Network location.
 *
 * Methods:
 *   startTracking()   — continuous updates with callback
 *   stopTracking()    — stop all updates
 *   isTracking()      — returns true if active
 *   getLastLocation() — one-shot best-effort position
 *   requestLocation() — legacy state-based single request (keeps backward compat)
 */
object DolphinLocation {
    private const val TAG = "DolphinLocation"
    private const val MIN_TIME_MS   = 5000L  // 5s
    private const val MIN_DIST_M    = 5f     // 5 metres

    private var locationManager: LocationManager? = null
    private var continuousListener: LocationListener? = null
    private var isCurrentlyTracking = false

    // ── Permission helper ─────────────────────────────────────────

    private fun hasPermission(ctx: Context): Boolean {
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) ==
               PackageManager.PERMISSION_GRANTED ||
               ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) ==
               PackageManager.PERMISSION_GRANTED
    }

    private fun getLM(ctx: Context): LocationManager {
        if (locationManager == null) {
            locationManager = ctx.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        }
        return locationManager!!
    }

    private fun bestProvider(lm: LocationManager): String {
        return when {
            lm.isProviderEnabled(LocationManager.GPS_PROVIDER)     -> LocationManager.GPS_PROVIDER
            lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
            else                                                    -> LocationManager.PASSIVE_PROVIDER
        }
    }

    // ── Continuous tracking ───────────────────────────────────────

    fun startTracking(ctx: Context, onLocation: (lat: Double, lng: Double, accuracy: Float) -> Unit) {
        if (!hasPermission(ctx)) {
            Log.e(TAG, "Location permission not granted")
            return
        }
        if (isCurrentlyTracking) stopTracking()

        val lm = getLM(ctx)
        continuousListener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                Log.d(TAG, "📍 Update: ${location.latitude}, ${location.longitude}")
                onLocation(location.latitude, location.longitude, location.accuracy)
            }
            @Deprecated("Deprecated in Java")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
            override fun onProviderEnabled(provider: String)  {}
            override fun onProviderDisabled(provider: String) {}
        }

        try {
            val provider = bestProvider(lm)
            lm.requestLocationUpdates(provider, MIN_TIME_MS, MIN_DIST_M, continuousListener!!)
            isCurrentlyTracking = true
            Log.d(TAG, "Location tracking started (provider=$provider)")
        } catch (e: SecurityException) {
            Log.e(TAG, "Security exception starting location tracking", e)
            continuousListener = null
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start location tracking", e)
            continuousListener = null
        }
    }

    fun stopTracking() {
        try {
            continuousListener?.let {
                locationManager?.removeUpdates(it)
                continuousListener = null
            }
            isCurrentlyTracking = false
            Log.d(TAG, "Location tracking stopped")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to stop location tracking", e)
        }
    }

    fun isTracking(): Boolean = isCurrentlyTracking

    // ── One-shot ──────────────────────────────────────────────────

    fun getLastLocation(ctx: Context, onLocation: (lat: Double, lng: Double, accuracy: Float) -> Unit) {
        if (!hasPermission(ctx)) {
            Log.e(TAG, "Location permission not granted")
            return
        }

        val lm = getLM(ctx)

        // Try to immediately return last known location
        val last = try {
            lm.getLastKnownLocation(LocationManager.GPS_PROVIDER)
                ?: lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
        } catch (e: SecurityException) { null }

        if (last != null) {
            onLocation(last.latitude, last.longitude, last.accuracy)
            return
        }

        // No cached location — request a single update
        try {
            val provider = bestProvider(lm)
            val listener = object : LocationListener {
                override fun onLocationChanged(location: Location) {
                    onLocation(location.latitude, location.longitude, location.accuracy)
                    try { lm.removeUpdates(this) } catch (_: Exception) {}
                }
                @Deprecated("Deprecated in Java")
                override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
                override fun onProviderEnabled(provider: String)  {}
                override fun onProviderDisabled(provider: String) {}
            }
            lm.requestSingleUpdate(provider, listener, null)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to request single location update", e)
        }
    }

    // ── Legacy API (state-key based) ──────────────────────────────

    fun requestLocation(ctx: Context, stateKey: String) {
        if (!hasPermission(ctx)) {
            Log.d(TAG, "Location permission not granted. Requesting...")
            if (ctx is Activity) {
                ActivityCompat.requestPermissions(
                    ctx,
                    arrayOf(Manifest.permission.ACCESS_FINE_LOCATION),
                    202
                )
            }
            return
        }

        getLastLocation(ctx) { lat, lng, _ ->
            DolphinStateEngine.handleAction("$stateKey:=$lat,$lng")
        }
    }

    // ── Provider Status ───────────────────────────────────────────

    fun isGPSEnabled(ctx: Context): Boolean =
        getLM(ctx).isProviderEnabled(LocationManager.GPS_PROVIDER)

    fun isNetworkProviderEnabled(ctx: Context): Boolean =
        getLM(ctx).isProviderEnabled(LocationManager.NETWORK_PROVIDER)

    fun getStatus(ctx: Context): Map<String, Any> = mapOf(
        "gps"         to isGPSEnabled(ctx),
        "network"     to isNetworkProviderEnabled(ctx),
        "tracking"    to isTracking(),
        "permission"  to hasPermission(ctx)
    )
}
