package io.dolphin.runtime.hardware

import android.Manifest
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import java.io.IOException
import java.util.UUID

/**
 * 📡 DolphinBluetooth
 *
 * Full Bluetooth classic API:
 *   isEnabled(), requestEnable(), disable()
 *   getPairedDevices()
 *   startDiscovery(), stopDiscovery()
 *   connectToDevice(), disconnectDevice()
 *   send(), receive()
 */
object DolphinBluetooth {
    private const val TAG = "DolphinBluetooth"
    private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

    private var adapter: BluetoothAdapter? = null
    private var socket:  BluetoothSocket?  = null
    private var discoveryReceiver: BroadcastReceiver? = null

    var onDeviceFound:     ((name: String, address: String) -> Unit)? = null
    var onDiscoveryFinish: (() -> Unit)? = null
    var onDataReceived:    ((data: String) -> Unit)? = null

    // ── Adapter ───────────────────────────────────────────────────

    private fun getAdapter(ctx: Context): BluetoothAdapter? {
        if (adapter == null) {
            adapter = (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
        }
        return adapter
    }

    fun isSupported(ctx: Context): Boolean = getAdapter(ctx) != null

    fun isEnabled(ctx: Context): Boolean {
        return try {
            getAdapter(ctx)?.isEnabled == true
        } catch (e: Exception) {
            Log.e(TAG, "Failed to check BT status", e)
            false
        }
    }

    fun requestEnable(ctx: Context) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                    Log.e(TAG, "BLUETOOTH_CONNECT permission required (Android 12+)")
                    return
                }
            }
            val intent = Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(intent)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to request BT enable", e)
        }
    }

    fun disable(ctx: Context) {
        try {
            @Suppress("DEPRECATION")
            getAdapter(ctx)?.disable()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to disable BT", e)
        }
    }

    // ── Paired Devices ────────────────────────────────────────────

    fun getPairedDevices(ctx: Context): List<Map<String, String>> {
        return try {
            val a = getAdapter(ctx) ?: return emptyList()

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                    Log.e(TAG, "BLUETOOTH_CONNECT permission required")
                    return emptyList()
                }
            }

            a.bondedDevices?.map { device ->
                mapOf(
                    "name"    to (device.name ?: "Unknown"),
                    "address" to device.address,
                    "type"    to device.type.toString(),
                    "bonded"  to "true"
                )
            } ?: emptyList()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to get paired devices", e)
            emptyList()
        }
    }

    // ── Discovery ─────────────────────────────────────────────────

    fun startDiscovery(ctx: Context) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_SCAN) != PackageManager.PERMISSION_GRANTED) {
                    Log.e(TAG, "BLUETOOTH_SCAN permission required")
                    return
                }
            } else {
                if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                    Log.e(TAG, "ACCESS_FINE_LOCATION required for BT discovery")
                    return
                }
            }

            stopDiscovery(ctx)

            discoveryReceiver = object : BroadcastReceiver() {
                override fun onReceive(context: Context, intent: Intent) {
                    when (intent.action) {
                        BluetoothDevice.ACTION_FOUND -> {
                            val device = intent.getParcelableExtra<BluetoothDevice>(BluetoothDevice.EXTRA_DEVICE)
                            device?.let {
                                val name    = try { it.name ?: "Unknown" } catch (_: Exception) { "Unknown" }
                                val address = it.address
                                Log.d(TAG, "BT Device found: $name ($address)")
                                onDeviceFound?.invoke(name, address)
                            }
                        }
                        BluetoothAdapter.ACTION_DISCOVERY_FINISHED -> {
                            Log.d(TAG, "BT Discovery finished")
                            onDiscoveryFinish?.invoke()
                        }
                    }
                }
            }

            val filter = IntentFilter().apply {
                addAction(BluetoothDevice.ACTION_FOUND)
                addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED)
            }
            ctx.registerReceiver(discoveryReceiver, filter)
            getAdapter(ctx)?.startDiscovery()
            Log.d(TAG, "BT Discovery started")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start BT discovery", e)
        }
    }

    fun stopDiscovery(ctx: Context) {
        try {
            getAdapter(ctx)?.cancelDiscovery()
            discoveryReceiver?.let {
                try { ctx.unregisterReceiver(it) } catch (_: Exception) {}
                discoveryReceiver = null
            }
            Log.d(TAG, "BT Discovery stopped")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to stop BT discovery", e)
        }
    }

    // ── Connect / Disconnect ──────────────────────────────────────

    fun connectToDevice(ctx: Context, address: String): Boolean {
        return try {
            val a = getAdapter(ctx) ?: return false
            val device = a.getRemoteDevice(address)
            a.cancelDiscovery()

            socket = device.createRfcommSocketToServiceRecord(SPP_UUID)
            socket?.connect()
            Log.d(TAG, "Connected to BT device: $address")

            Thread {
                listenForData()
            }.start()

            true
        } catch (e: IOException) {
            Log.e(TAG, "Failed to connect to BT device: $address", e)
            socket?.close()
            socket = null
            false
        } catch (e: Exception) {
            Log.e(TAG, "BT connect error", e)
            false
        }
    }

    fun disconnectDevice() {
        try {
            socket?.close()
            socket = null
            Log.d(TAG, "BT device disconnected")
        } catch (e: Exception) {
            Log.e(TAG, "BT disconnect error", e)
        }
    }

    fun isConnected(): Boolean = socket?.isConnected == true

    // ── Data Transfer ─────────────────────────────────────────────

    fun send(data: String): Boolean {
        return try {
            val stream = socket?.outputStream ?: return false
            stream.write(data.toByteArray())
            stream.flush()
            true
        } catch (e: Exception) {
            Log.e(TAG, "BT send error", e)
            false
        }
    }

    private fun listenForData() {
        try {
            val stream = socket?.inputStream ?: return
            val buffer = ByteArray(1024)
            while (socket?.isConnected == true) {
                val bytesRead = stream.read(buffer)
                if (bytesRead > 0) {
                    val data = String(buffer, 0, bytesRead)
                    onDataReceived?.invoke(data)
                }
            }
        } catch (e: IOException) {
            Log.d(TAG, "BT data stream ended")
        }
    }
}
