package io.dolphin.runtime

import android.app.Service
import android.content.Intent
import android.os.IBinder
import android.util.Log
import android.content.pm.ServiceInfo
import android.os.Build
import android.telecom.PhoneAccount
import android.telecom.PhoneAccountHandle
import android.telecom.TelecomManager
import android.content.ComponentName
import android.net.Uri
import android.os.Bundle
import android.content.Context

class DolphinBackgroundService : Service() {

    private lateinit var notificationHelper: NotificationHelper
    private var isConnected = false

    override fun onCreate() {
        super.onCreate()
        notificationHelper = NotificationHelper(this)
        registerPhoneAccount()
        Log.d("DolphinService", "Background Service Created")
    }

    private fun registerPhoneAccount() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val telecomManager = getSystemService(Context.TELECOM_SERVICE) as TelecomManager
                val componentName = ComponentName(this, DolphinConnectionService::class.java)
                val phoneAccountHandle = PhoneAccountHandle(componentName, "DolphinAccount")
                
                val phoneAccount = PhoneAccount.builder(phoneAccountHandle, "Dolphin Native")
                    .setCapabilities(PhoneAccount.CAPABILITY_SELF_MANAGED)
                    .build()
                
                telecomManager.registerPhoneAccount(phoneAccount)
            }
        } catch (e: Exception) {
            Log.e("DolphinService", "Telecom register error: ${e.message}")
        }
    }

    private fun simulateTelecomCall(from: String, isVideo: Boolean) {
        // 1. Show high-priority notification
        notificationHelper.showIncomingCall(from, isVideo)

        // 2. Try to wake up/navigate MainActivity immediately if in simulation mode
        try {
            val intent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra("action", "incoming_call")
                putExtra("from", from)
            }
            startActivity(intent)
        } catch (e: Exception) {
            Log.e("DolphinService", "Failed to auto-start MainActivity: ${e.message}")
        }

        // 3. Optional: Real Telecom simulation (might fail if not default dialer)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val telecomManager = getSystemService(Context.TELECOM_SERVICE) as TelecomManager
                val componentName = ComponentName(this, DolphinConnectionService::class.java)
                val phoneAccountHandle = PhoneAccountHandle(componentName, "DolphinAccount")
                
                val extras = Bundle().apply {
                    putString("CALLER_NAME", from)
                    if (isVideo) {
                        putInt(TelecomManager.EXTRA_INCOMING_VIDEO_STATE, android.telecom.VideoProfile.STATE_BIDIRECTIONAL)
                    }
                }
                
                val uri = Uri.fromParts("tel", from.replace(Regex("[^0-9+]"), ""), null)
                val callExtras = Bundle().apply {
                    putParcelable(TelecomManager.EXTRA_INCOMING_CALL_ADDRESS, uri)
                    putBundle(TelecomManager.EXTRA_INCOMING_CALL_EXTRAS, extras)
                }
                
                telecomManager.addNewIncomingCall(phoneAccountHandle, callExtras)
            }
        } catch (e: Exception) {
            Log.e("DolphinService", "Telecom simulation error: ${e.message}")
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NotificationHelper.NOTIF_ID_SERVICE, 
                notificationHelper.getServiceNotification(),
                ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL
            )
        } else {
            startForeground(NotificationHelper.NOTIF_ID_SERVICE, notificationHelper.getServiceNotification())
        }
        
        Log.d("DolphinService", "Background Service Started - Intercom Active")
        
        // Handle simulation intents from UI
        intent?.let {
            val action = it.getStringExtra("action")
            if (action == "SIMULATE_EVENT") {
                val type = it.getStringExtra("type") ?: "CALL"
                val from = it.getStringExtra("from") ?: "Dolphin Visitor"
                val msg = it.getStringExtra("message") ?: ""
                handleIncomingEvent(type, from, msg)
            }
        }

        connectToIntercom()

        return START_STICKY
    }

    private fun connectToIntercom() {
        if (isConnected) return
        isConnected = true
        Log.d("DolphinService", "Connected to HTTP Intercom Server")
    }

    fun handleIncomingEvent(eventType: String, from: String, message: String = "") {
        when (eventType) {
            "CALL" -> {
                Log.d("DolphinService", "Incoming call from $from")
                simulateTelecomCall(from, isVideo = false)
            }
            "VIDEO_CALL" -> {
                Log.d("DolphinService", "Incoming video call from $from")
                simulateTelecomCall(from, isVideo = true)
            }
            "SMS", "MESSAGE" -> {
                Log.d("DolphinService", "Incoming message from $from")
                notificationHelper.showMessage(from, message)
            }
            else -> {
                Log.d("DolphinService", "Unknown event type: $eventType")
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        isConnected = false
        Log.d("DolphinService", "Background Service Destroyed")
    }

    override fun onBind(intent: Intent?): IBinder? {
        return null
    }
}
