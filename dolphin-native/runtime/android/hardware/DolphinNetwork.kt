package io.dolphin.runtime.hardware

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.util.Log

/**
 * 🌐 DolphinNetwork
 *
 * Network state detection (no permissions required for passive checks).
 * Methods:
 *   isConnected()       — any internet connection
 *   isWifiConnected()   — Wi-Fi transport
 *   isCellularConnected()— mobile data transport
 *   isEthernetConnected()— wired ethernet
 *   getNetworkType()    — "wifi" | "cellular" | "ethernet" | "none"
 *   getConnectionInfo() — full map with all details
 *   startMonitoring()   — register callback for changes
 *   stopMonitoring()    — unregister callback
 */
object DolphinNetwork {
    private const val TAG = "DolphinNetwork"

    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    var onNetworkChange: ((connected: Boolean, type: String) -> Unit)? = null

    // ── Internal helper ────────────────────────────────────────────

    private fun getCapabilities(ctx: Context): NetworkCapabilities? {
        return try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val network = cm.activeNetwork ?: return null
            cm.getNetworkCapabilities(network)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to get network capabilities", e)
            null
        }
    }

    // ── Public API ─────────────────────────────────────────────────

    fun isConnected(ctx: Context): Boolean {
        val cap = getCapabilities(ctx) ?: return false
        return cap.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
               cap.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ||
               cap.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
    }

    fun isWifiConnected(ctx: Context): Boolean {
        return getCapabilities(ctx)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
    }

    fun isCellularConnected(ctx: Context): Boolean {
        return getCapabilities(ctx)?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true
    }

    fun isEthernetConnected(ctx: Context): Boolean {
        return getCapabilities(ctx)?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true
    }

    fun getNetworkType(ctx: Context): String {
        val cap = getCapabilities(ctx) ?: return "none"
        return when {
            cap.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)     -> "wifi"
            cap.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
            cap.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
            else                                                       -> "none"
        }
    }

    fun getConnectionInfo(ctx: Context): Map<String, Any> {
        val cap       = getCapabilities(ctx)
        val connected = cap != null &&
            (cap.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
             cap.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ||
             cap.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))

        return mapOf(
            "connected"     to connected,
            "wifi"          to (cap?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true),
            "cellular"      to (cap?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true),
            "ethernet"      to (cap?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true),
            "type"          to getNetworkType(ctx),
            "hasInternet"   to (cap?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true),
            "validated"     to (cap?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true)
        )
    }

    // ── Network Monitoring ─────────────────────────────────────────

    fun startMonitoring(ctx: Context, onChange: (connected: Boolean, type: String) -> Unit) {
        onNetworkChange = onChange
        try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val request = NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build()

            networkCallback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    onChange(true, getNetworkType(ctx))
                }
                override fun onLost(network: Network) {
                    onChange(false, "none")
                }
                override fun onCapabilitiesChanged(network: Network, networkCapabilities: NetworkCapabilities) {
                    onChange(true, getNetworkType(ctx))
                }
            }

            cm.registerNetworkCallback(request, networkCallback!!)
            Log.d(TAG, "Network monitoring started")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start network monitoring", e)
        }
    }

    fun stopMonitoring(ctx: Context) {
        try {
            networkCallback?.let {
                val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
                cm.unregisterNetworkCallback(it)
                networkCallback = null
                Log.d(TAG, "Network monitoring stopped")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to stop network monitoring", e)
        }
    }
}
