package io.dolphin.runtime.hardware

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.nfc.NdefMessage
import android.nfc.NdefRecord
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.tech.Ndef
import android.nfc.tech.NdefFormatable
import android.os.Bundle
import android.util.Log
import java.io.IOException
import java.nio.charset.Charset

/**
 * 💳 DolphinNFC
 *
 * NFC read/write via Android Foreground Dispatch.
 *
 * Usage in MainActivity:
 *   1. onResume()  → DolphinNFC.enableForegroundDispatch(this)
 *   2. onPause()   → DolphinNFC.disableForegroundDispatch(this)
 *   3. onNewIntent → DolphinNFC.handleIntent(intent)
 */
object DolphinNFC {
    private const val TAG = "DolphinNFC"

    private var pendingWritePayload: String? = null
    private var mode: String = "idle" // "idle" | "read" | "write"

    var onRead:   ((text: String, raw: ByteArray?) -> Unit)? = null
    var onWrite:  ((success: Boolean, message: String) -> Unit)? = null
    var onError:  ((message: String) -> Unit)? = null

    // ── State ─────────────────────────────────────────────────────

    fun isSupported(ctx: Context): Boolean {
        return try {
            NfcAdapter.getDefaultAdapter(ctx) != null
        } catch (e: Exception) {
            Log.e(TAG, "NFC support check failed", e)
            false
        }
    }

    fun isEnabled(ctx: Context): Boolean {
        return try {
            NfcAdapter.getDefaultAdapter(ctx)?.isEnabled == true
        } catch (e: Exception) {
            Log.e(TAG, "NFC enabled check failed", e)
            false
        }
    }

    // ── Foreground Dispatch ───────────────────────────────────────

    fun enableForegroundDispatch(activity: Activity) {
        try {
            val adapter = NfcAdapter.getDefaultAdapter(activity) ?: return
            val intent  = Intent(activity, activity.javaClass).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
            val pendingIntent = android.app.PendingIntent.getActivity(
                activity, 0, intent,
                android.app.PendingIntent.FLAG_MUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT
            )
            adapter.enableForegroundDispatch(activity, pendingIntent, null, null)
            Log.d(TAG, "NFC foreground dispatch enabled")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to enable NFC foreground dispatch", e)
        }
    }

    fun disableForegroundDispatch(activity: Activity) {
        try {
            NfcAdapter.getDefaultAdapter(activity)?.disableForegroundDispatch(activity)
            Log.d(TAG, "NFC foreground dispatch disabled")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to disable NFC foreground dispatch", e)
        }
    }

    // ── Mode Control ──────────────────────────────────────────────

    fun startReadMode(ctx: Context) {
        mode                = "read"
        pendingWritePayload = null
        Log.d(TAG, "NFC read mode activated — waiting for tag")
    }

    fun startWriteMode(ctx: Context, payload: String) {
        mode                = "write"
        pendingWritePayload = payload
        Log.d(TAG, "NFC write mode activated — waiting for tag")
    }

    fun stopMode(ctx: Context) {
        mode                = "idle"
        pendingWritePayload = null
        Log.d(TAG, "NFC mode cleared")
    }

    // ── Intent Handling ───────────────────────────────────────────

    fun handleIntent(intent: Intent) {
        if (NfcAdapter.ACTION_NDEF_DISCOVERED  != intent.action &&
            NfcAdapter.ACTION_TAG_DISCOVERED   != intent.action &&
            NfcAdapter.ACTION_TECH_DISCOVERED  != intent.action) {
            return
        }

        val tag = intent.getParcelableExtra<Tag>(NfcAdapter.EXTRA_TAG) ?: return

        when (mode) {
            "read"  -> readTag(tag)
            "write" -> {
                val payload = pendingWritePayload
                if (!payload.isNullOrEmpty()) writeTag(tag, payload)
                else onError?.invoke("No write payload set")
            }
            else    -> readTag(tag) // default — always read
        }
    }

    // ── Read ──────────────────────────────────────────────────────

    private fun readTag(tag: Tag) {
        try {
            val ndef = Ndef.get(tag)
            if (ndef != null) {
                ndef.connect()
                val message = ndef.ndefMessage
                ndef.close()

                if (message != null) {
                    val text = parseNdefMessage(message)
                    Log.d(TAG, "NFC read: $text")
                    onRead?.invoke(text, message.toByteArray())
                } else {
                    onRead?.invoke("", null)
                }
            } else {
                Log.w(TAG, "Tag does not contain NDEF data")
                onRead?.invoke("", null)
            }
        } catch (e: IOException) {
            Log.e(TAG, "NFC read error", e)
            onError?.invoke("NFC read failed: ${e.message}")
        }
    }

    private fun parseNdefMessage(message: NdefMessage): String {
        val sb = StringBuilder()
        for (record in message.records) {
            if (record.tnf == NdefRecord.TNF_WELL_KNOWN && record.type.contentEquals(NdefRecord.RTD_TEXT)) {
                val payload = record.payload
                val encoding = if (payload[0].toInt() and 0x80 == 0) "UTF-8" else "UTF-16"
                val langLen  = payload[0].toInt() and 0x3F
                sb.append(String(payload, langLen + 1, payload.size - langLen - 1, Charset.forName(encoding)))
            } else if (record.tnf == NdefRecord.TNF_WELL_KNOWN && record.type.contentEquals(NdefRecord.RTD_URI)) {
                sb.append(record.toUri().toString())
            } else {
                sb.append(String(record.payload))
            }
        }
        return sb.toString()
    }

    // ── Write ─────────────────────────────────────────────────────

    private fun writeTag(tag: Tag, payload: String) {
        try {
            val textRecord = NdefRecord.createTextRecord("en", payload)
            val message    = NdefMessage(arrayOf(textRecord))

            val ndef = Ndef.get(tag)
            if (ndef != null) {
                ndef.connect()
                if (!ndef.isWritable) {
                    onWrite?.invoke(false, "Tag is read-only")
                    ndef.close()
                    return
                }
                if (ndef.maxSize < message.byteArrayLength) {
                    onWrite?.invoke(false, "Tag too small: ${ndef.maxSize} < ${message.byteArrayLength} bytes")
                    ndef.close()
                    return
                }
                ndef.writeNdefMessage(message)
                ndef.close()
                Log.d(TAG, "NFC write success: $payload")
                onWrite?.invoke(true, "Written successfully")
                pendingWritePayload = null
                mode = "idle"
            } else {
                // Try to format blank tags
                val formatable = NdefFormatable.get(tag)
                if (formatable != null) {
                    formatable.connect()
                    formatable.format(message)
                    formatable.close()
                    Log.d(TAG, "NFC blank tag formatted and written: $payload")
                    onWrite?.invoke(true, "Formatted and written")
                    pendingWritePayload = null
                    mode = "idle"
                } else {
                    onWrite?.invoke(false, "Tag does not support NDEF")
                }
            }
        } catch (e: IOException) {
            Log.e(TAG, "NFC write error", e)
            onWrite?.invoke(false, "NFC write failed: ${e.message}")
        }
    }
}
