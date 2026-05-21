package io.dolphin.runtime.hardware

import android.content.Context
import android.hardware.camera2.CameraManager
import android.util.Log

object DolphinFlashlight {
    fun setFlashlight(ctx: Context, state: Boolean) {
        try {
            val cameraManager = ctx.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            // Usually the first camera is the back camera with a flash
            val cameraId = cameraManager.cameraIdList.firstOrNull()
            
            if (cameraId != null) {
                cameraManager.setTorchMode(cameraId, state)
                Log.d("DolphinFlashlight", "Flashlight turned ${if(state) "ON" else "OFF"}")
            } else {
                Log.e("DolphinFlashlight", "No camera with flashlight found")
            }
        } catch (e: Exception) {
            Log.e("DolphinFlashlight", "Failed to toggle flashlight", e)
        }
    }
}
