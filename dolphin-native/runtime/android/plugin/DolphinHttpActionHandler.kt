package io.dolphin.runtime.plugin

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import io.dolphin.runtime.DolphinStateEngine
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject
import org.json.JSONArray

/**
 * 🌊 DolphinHttpActionHandler
 *
 * Built-in action handler for making HTTP GET/POST requests and storing results
 * in DolphinStateEngine — so any state-bound component auto-updates the UI.
 *
 * Usage in layouts:
 *   action="http:get:https://api.example.com/data:stateKey"
 *   action="http:post:https://api.example.com/data:stateKey"
 *
 * Value param can carry a JSON string body for POST requests.
 *
 * On success: DolphinStateEngine.set("stateKey", parsedText) → UI updates.
 * On failure: DolphinStateEngine.set("stateKey_error", errorMessage)
 */
class DolphinHttpActionHandler : DolphinActionHandler {
    private val TAG = "DolphinHttp"

    override fun canHandle(action: String): Boolean {
        return action.startsWith("http:get:") || action.startsWith("http:post:")
    }

    override fun handleAction(ctx: Context, action: String, value: Any?): Boolean {
        // Parse: http:get:url:stateKey  OR  http:post:url:stateKey
        val parts = action.split(":", limit = 4)
        if (parts.size < 3) {
            Log.w(TAG, "Invalid http action format: $action")
            return false
        }

        val method     = parts[1].uppercase() // "GET" or "POST"
        val urlStr     = parts[2]
        val stateKey   = if (parts.size >= 4) parts[3] else "httpResult"
        val body       = value?.toString() ?: ""

        Log.d(TAG, "HTTP $method → $urlStr → stateKey=$stateKey")

        Thread {
            try {
                val connection = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                    requestMethod     = method
                    connectTimeout    = 10_000
                    readTimeout       = 10_000
                    setRequestProperty("Accept", "application/json")
                    doInput           = true

                    if (method == "POST" && body.isNotBlank()) {
                        doOutput = true
                        setRequestProperty("Content-Type", "application/json")
                        outputStream.bufferedWriter().use { it.write(body) }
                    }
                }

                val responseCode = connection.responseCode
                val rawResponse = connection.inputStream.bufferedReader().readText()
                connection.disconnect()

                Log.d(TAG, "HTTP Response [$responseCode]: ${rawResponse.take(200)}")

                // Parse JSON and extract a display-friendly value
                val displayValue = try {
                    val json = JSONObject(rawResponse)
                    // Try common keys: name, title, message, result, status, data
                    listOf("name", "title", "message", "result", "status").firstOrNull { json.has(it) }
                        ?.let { json.getString(it) } ?: rawResponse.take(200)
                } catch (_: Exception) {
                    try {
                        // Maybe it's a JSON array — just count items
                        val arr = JSONArray(rawResponse)
                        "${arr.length()} items loaded"
                    } catch (_: Exception) {
                        rawResponse.take(200)
                    }
                }

                Handler(Looper.getMainLooper()).post {
                    DolphinStateEngine.set(stateKey, displayValue)
                    DolphinStateEngine.set("${stateKey}_status", responseCode.toString())
                    DolphinStateEngine.set("${stateKey}_raw", rawResponse.take(500))
                }

            } catch (e: Exception) {
                Log.e(TAG, "HTTP request failed: ${e.message}", e)
                Handler(Looper.getMainLooper()).post {
                    DolphinStateEngine.set("${stateKey}_error", e.message ?: "Network error")
                    DolphinStateEngine.set(stateKey, "❌ Error: ${e.message}")
                }
            }
        }.start()

        return true // Handled (async, result will update state later)
    }
}
