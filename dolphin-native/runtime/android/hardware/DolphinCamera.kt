package io.dolphin.runtime.hardware

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.MediaStore
import android.util.Log

/**
 * 📷 DolphinCamera
 *
 * Camera intents — photo, video, front camera, QR/barcode scanner.
 * All launched via system intents (no custom CameraX needed here).
 */
object DolphinCamera {
    private const val TAG = "DolphinCamera"

    fun hasCamera(ctx: Context): Boolean =
        ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)

    fun hasFrontCamera(ctx: Context): Boolean =
        ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FRONT)

    // ── Photo ─────────────────────────────────────────────────────

    fun openCamera(ctx: Context) {
        try {
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (intent.resolveActivity(ctx.packageManager) != null) {
                ctx.startActivity(intent)
                Log.d(TAG, "Photo camera opened")
            } else {
                openFallbackCamera(ctx)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to open camera", e)
        }
    }

    // ── Video ─────────────────────────────────────────────────────

    fun openVideoCamera(ctx: Context) {
        try {
            val intent = Intent(MediaStore.ACTION_VIDEO_CAPTURE).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (intent.resolveActivity(ctx.packageManager) != null) {
                ctx.startActivity(intent)
                Log.d(TAG, "Video camera opened")
            } else {
                Log.e(TAG, "No video camera app available")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to open video camera", e)
        }
    }

    // ── Front Camera ──────────────────────────────────────────────

    fun openFrontCamera(ctx: Context) {
        try {
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                putExtra("android.intent.extras.CAMERA_FACING", android.hardware.Camera.CameraInfo.CAMERA_FACING_FRONT)
                putExtra("android.intent.extras.LENS_FACING_FRONT", 1)
                putExtra("android.intent.extra.USE_FRONT_CAMERA", true)
            }
            if (intent.resolveActivity(ctx.packageManager) != null) {
                ctx.startActivity(intent)
                Log.d(TAG, "Front camera opened")
            } else {
                openCamera(ctx)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to open front camera", e)
            openCamera(ctx)
        }
    }

    // ── QR / Barcode Scanner ──────────────────────────────────────

    fun openQRScanner(ctx: Context) {
        try {
            // Try ZXing (Barcode Scanner) first
            val zxing = Intent("com.google.zxing.client.android.SCAN").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                putExtra("SCAN_MODE", "QR_CODE_MODE")
            }
            if (zxing.resolveActivity(ctx.packageManager) != null) {
                ctx.startActivity(zxing)
                Log.d(TAG, "QR scanner opened via ZXing")
                return
            }

            // Fallback: Google Lens / any scanner that handles the action
            val lens = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(lens)
            Log.d(TAG, "QR scanner fallback to camera")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to open QR scanner", e)
        }
    }

    // ── Gallery picker ────────────────────────────────────────────

    fun openGallery(ctx: Context) {
        try {
            val intent = Intent(Intent.ACTION_PICK, MediaStore.Images.Media.EXTERNAL_CONTENT_URI).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                type = "image/*"
            }
            ctx.startActivity(intent)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to open gallery", e)
        }
    }

    // ── Helpers ───────────────────────────────────────────────────

    private fun openFallbackCamera(ctx: Context) {
        try {
            val intent = Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(intent)
        } catch (e: Exception) {
            Log.e(TAG, "Fallback camera also failed", e)
        }
    }
}
