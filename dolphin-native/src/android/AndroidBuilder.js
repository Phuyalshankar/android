'use strict';

/**
 * 🌊 Dolphin Android Builder
 * Generates a full Android project and builds APK — NO Android Studio needed.
 *
 * Requirements:
 *   - Java JDK 11+
 *   - Android SDK (run: dolphin android setup)
 *   - ANDROID_HOME env variable
 */

const fs    = require('fs');
const path  = require('path');
const https = require('https');
const { execSync, spawn } = require('child_process');
const os    = require('os');

const DOLPHIN_RUNTIME_DIR  = path.join(__dirname, '..', '..', 'runtime', 'android');
const GRADLE_WRAPPER_JAR_URL = 'https://raw.githubusercontent.com/gradle/gradle/v8.5.0/gradle/wrapper/gradle-wrapper.jar';
const DOLPHIN_HOME           = path.join(os.homedir(), '.dolphin');
const DOLPHIN_SDK_DIR        = path.join(DOLPHIN_HOME, 'android-sdk');
const CACHED_JAR_PATH        = path.join(DOLPHIN_HOME, 'gradle-wrapper', 'gradle-wrapper.jar');

class AndroidBuilder {
    constructor(options = {}) {
        this.appName     = options.appName     || 'DolphinApp';
        this.packageName = options.package     || 'io.dolphin.app';
        this.versionName = options.version     || '1.0.0';
        this.versionCode = options.versionCode || 1;
        this.minSdk      = options.minSdk      || 24;
        this.targetSdk   = options.targetSdk   || 34;
        this.compileSdk  = options.compileSdk  || 34;
        this.release     = options.release     || false;
        this.verbose     = options.verbose     || false;
        this.projectDir  = options.projectDir  || path.resolve(process.cwd(), '.dolphin-android');
        this.dolpBundle  = options.dolpBundle  || null;
        this.entryScreen = options.entryScreen || 'Home';
        this.devHost     = this._resolveDevHost(options.devHost);
        this.devPort     = options.devPort     || 7788;
        this.shouldRun   = options.run         || false;
    }

    _getLocalIP() {
        const interfaces = os.networkInterfaces();
        for (const name of Object.keys(interfaces)) {
            for (const iface of interfaces[name]) {
                if (iface.family === 'IPv4' && !iface.internal) {
                    return iface.address;
                }
            }
        }
        return null;
    }

    _resolveDevHost(host) {
        // `0.0.0.0` is valid for the server to listen on, but Android devices
        // cannot connect to it directly. Bake a reachable host into debug APKs.
        if (!host || host === '0.0.0.0') {
            return this._getLocalIP() || '10.0.2.2';
        }
        return host;
    }

    async build() {
        console.log('\n  🤖 DOLPHIN ANDROID BUILDER');
        console.log('  ══════════════════════════════════════════');

        this._checkPrereqs();

        this._step('Generating Android project...');
        this._generateProject();

        this._step('Setting up Gradle wrapper JAR...');
        await this._downloadGradleWrapperJar();

        this._step('Copying Dolphin Native Runtime (.kt files)...');
        this._copyRuntimeFiles();

        if (this.dolpBundle) {
            this._step('Embedding .dolp bundle...');
            this._embedBundle();
        }

        this._step(`Building APK (${this.release ? 'release' : 'debug'})...`);
        const apkPath = await this._runGradle();

        this._step('Copying APK to dist/...');
        const finalApk = this._copyApk(apkPath);

        if (this.shouldRun) {
            await this._installAndRun(finalApk);
        }

        console.log('\n  ══════════════════════════════════════════');
        console.log('  ✅ BUILD SUCCESS');
        console.log(`  📱 APK: ${finalApk}`);
        console.log(`  📦 Size: ${(fs.statSync(finalApk).size / 1024).toFixed(0)} KB`);
        console.log('\n  Install on device:');
        console.log(`    adb install -r ${finalApk}\n`);

        return finalApk;
    }

    _checkPrereqs() {
        this._step('Checking prerequisites...');
        
        let javaOutput = '';
        let javaFound = false;

        // Try default java command
        try {
            javaOutput = execSync('java -version 2>&1', { encoding: 'utf8' });
            javaFound = true;
        } catch {
            // Try common Microsoft JDK locations on this system
            const possiblePaths = [
                'C:\\Program Files\\Microsoft\\jdk-17.0.18.8-hotspot\\bin\\java.exe',
                'C:\\Program Files\\Microsoft\\jdk-11.0.30.7-hotspot\\bin\\java.exe'
            ];
            for (const p of possiblePaths) {
                if (fs.existsSync(p)) {
                    try {
                        javaOutput = execSync(`"${p}" -version 2>&1`, { encoding: 'utf8' });
                        process.env.JAVA_HOME = path.dirname(path.dirname(p));
                        process.env.PATH = path.dirname(p) + path.delimiter + process.env.PATH;
                        javaFound = true;
                        break;
                    } catch {}
                }
            }
        }

        if (javaFound) {
            this._log('   ✅ Java: ' + javaOutput.split('\n')[0]);
        } else {
            this._fatal(
                'Java JDK not found. Install JDK 11+:\n' +
                '    Windows: winget install Microsoft.OpenJDK.11\n' +
                '    Mac:     brew install openjdk@11\n' +
                '    Linux:   sudo apt install openjdk-11-jdk\n' +
                '    Download: https://adoptium.net'
            );
        }

        const androidHome = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), '.dolphin', 'android-sdk');
        if (!androidHome || !fs.existsSync(androidHome)) {
            this._fatal('Android SDK not found.\n    Run: dolphin android setup  ← installs everything automatically');
        }
        this._log(`   ✅ Android SDK: ${androidHome}`);
        this.androidHome = androidHome;
        process.env.ANDROID_HOME = androidHome; // Ensure exported
    }

    // ── KEY FIX: Download the real gradle-wrapper.jar ───────────────
    async _downloadGradleWrapperJar() {
        const jarDest = path.join(this.projectDir, 'gradle', 'wrapper', 'gradle-wrapper.jar');

        // Use local cache (~/.dolphin/gradle-wrapper-8.5.jar) if present
        if (fs.existsSync(CACHED_JAR_PATH)) {
            fs.copyFileSync(CACHED_JAR_PATH, jarDest);
            this._log('   ✅ gradle-wrapper.jar (from cache)');
            return;
        }

        this._log('   Downloading gradle-wrapper.jar from GitHub (~60KB)...');
        fs.mkdirSync(path.dirname(CACHED_JAR_PATH), { recursive: true });

        try {
            await this._download(GRADLE_WRAPPER_JAR_URL, CACHED_JAR_PATH);
            if (fs.existsSync(CACHED_JAR_PATH)) {
                fs.copyFileSync(CACHED_JAR_PATH, jarDest);
                this._log('   ✅ gradle-wrapper.jar downloaded and cached in ~/.dolphin/');
            }
        } catch (err) {
            this._log('   ⚠️  Download failed: ' + err.message);
            this._log('   Trying system gradle...');
            try {
                execSync('gradle wrapper --gradle-version=8.5', {
                    cwd: this.projectDir, stdio: 'pipe'
                });
                this._log('   ✅ Gradle wrapper generated via system gradle');
            } catch {
                this._fatal(
                    'Could not set up Gradle wrapper.\n' +
                    '    Option 1: Ensure internet connection (auto-download)\n' +
                    '    Option 2: Install Gradle: https://gradle.org/install/\n' +
                    '    Option 3: Run "gradle wrapper" in the project dir manually'
                );
            }
        }
    }

    _generateProject() {
        const proj   = this.projectDir;
        const pkg    = this.packageName;
        const pkgDir = pkg.replace(/\./g, '/');

        ['app/src/main/java/' + pkgDir, 'app/src/main/java/io/dolphin/runtime',
         'app/src/main/res/layout', 'app/src/main/res/values', 'app/src/main/res/drawable',
         'app/src/main/assets', 'gradle/wrapper'
        ].forEach(d => fs.mkdirSync(path.join(proj, d), { recursive: true }));

        this._write('settings.gradle', `rootProject.name = "${this.appName}"\ninclude ':app'\n`);

        this._write('build.gradle',
`buildscript {
    ext.kotlin_version = '1.9.22'
    repositories { google(); mavenCentral() }
    dependencies {
        classpath 'com.android.tools.build:gradle:8.2.2'
        classpath "org.jetbrains.kotlin:kotlin-gradle-plugin:$kotlin_version"
    }
}
allprojects { repositories { google(); mavenCentral() } }
task clean(type: Delete) { delete rootProject.buildDir }
`);

        this._write('app/build.gradle',
`plugins {
    id 'com.android.application'
    id 'kotlin-android'
}
android {
    namespace         '${pkg}'
    compileSdk        ${this.compileSdk}
    buildFeatures { buildConfig = true }
    defaultConfig {
        applicationId '${pkg}'
        minSdk        ${this.minSdk}
        targetSdk     ${this.targetSdk}
        versionCode   ${this.versionCode}
        versionName   '${this.versionName}'
    }
    buildTypes {
        release { minifyEnabled false; proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro' }
        debug   { debuggable true }
    }
    compileOptions { sourceCompatibility JavaVersion.VERSION_11; targetCompatibility JavaVersion.VERSION_11 }
    kotlinOptions  { jvmTarget = '11' }
    sourceSets { main { java.srcDirs = ['src/main/java']; assets.srcDirs = ['src/main/assets'] } }
}
dependencies {
    implementation "org.jetbrains.kotlin:kotlin-stdlib:$kotlin_version"
    implementation 'androidx.core:core-ktx:1.12.0'
    implementation 'androidx.appcompat:appcompat:1.6.1'
    implementation 'com.google.android.material:material:1.11.0'
    implementation 'androidx.drawerlayout:drawerlayout:1.2.0'
    implementation 'androidx.constraintlayout:constraintlayout:2.1.4'
}
`);

        this._write('gradle.properties',
`org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`);

        this._write('gradle/wrapper/gradle-wrapper.properties',
`distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\\://services.gradle.org/distributions/gradle-8.5-bin.zip
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
`);

        // Proper gradlew that invokes the JAR we download
        this._write('gradlew',
`#!/bin/sh
APP_HOME="$(cd "$(dirname "$0")" && pwd)"
JAVA_CMD=java
if [ -n "$JAVA_HOME" ]; then JAVA_CMD="$JAVA_HOME/bin/java"; fi
exec "$JAVA_CMD" -jar "$APP_HOME/gradle/wrapper/gradle-wrapper.jar" "$@"
`);
        this._write('gradlew.bat',
`@rem Dolphin Gradle wrapper for Windows
@if "%DEBUG%"=="" @echo off
set JAVA_EXE=java.exe
if defined JAVA_HOME set JAVA_EXE=%JAVA_HOME%\\bin\\java.exe
"%JAVA_EXE%" -jar "%~dp0gradle\\wrapper\\gradle-wrapper.jar" %*
`);
        try { fs.chmodSync(path.join(proj, 'gradlew'), 0o755); } catch {}

        this._write('app/src/main/AndroidManifest.xml',
`<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET"/>
    <uses-permission android:name="android.permission.CAMERA"/>
    <uses-permission android:name="android.permission.RECORD_AUDIO"/>
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"/>
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"/>
    <uses-permission android:name="android.permission.BLUETOOTH"/>
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT"/>
    <uses-permission android:name="android.permission.VIBRATE"/>
    <uses-feature android:name="android.hardware.camera" android:required="false"/>
    <uses-feature android:name="android.hardware.camera.flash" android:required="false"/>
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_PHONE_CALL"/>
    <uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT"/>
    <uses-permission android:name="android.permission.MANAGE_OWN_CALLS"/>
    <uses-permission android:name="android.permission.READ_PHONE_STATE"/>
    <uses-permission android:name="android.permission.CALL_PHONE"/>
    <uses-permission android:name="android.permission.BIND_TELECOM_CONNECTION_SERVICE"/>
    
    <application android:label="${this.appName}" android:theme="@style/Theme.DolphinApp"
        android:allowBackup="true" android:supportsRtl="true">
        <activity android:name=".MainActivity" android:exported="true"
            android:launchMode="singleInstance"
            android:showWhenLocked="true"
            android:turnScreenOn="true"
            android:configChanges="orientation|screenSize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN"/>
                <category android:name="android.intent.category.LAUNCHER"/>
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.DIAL"/>
                <category android:name="android.intent.category.DEFAULT"/>
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.DIAL"/>
                <category android:name="android.intent.category.DEFAULT"/>
                <data android:scheme="tel"/>
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW"/>
                <category android:name="android.intent.category.DEFAULT"/>
                <category android:name="android.intent.category.BROWSABLE"/>
                <data android:scheme="tel"/>
            </intent-filter>
        </activity>
        
        <service
            android:name="io.dolphin.runtime.DolphinBackgroundService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="phoneCall" />
            
        <service
            android:name="io.dolphin.runtime.DolphinConnectionService"
            android:permission="android.permission.BIND_TELECOM_CONNECTION_SERVICE"
            android:exported="true">
            <intent-filter>
                <action android:name="android.telecom.ConnectionService" />
            </intent-filter>
        </service>
    </application>
</manifest>
`);

        this._write(`app/src/main/java/${pkgDir}/DolphinService.kt`,
`package ${pkg}

import android.content.Context
import android.util.Log
import org.json.JSONObject

class DolphinService(private val context: Context) {
    var onAction: ((action: String, value: String?) -> Unit)? = null

    fun handleAction(action: String, value: Any?) {
        val json = JSONObject()
        json.put("action", action)
        json.put("value", value?.toString() ?: "")
        Log.d("DolphinService", "Handling action: \$json")
        onAction?.invoke(action, value?.toString())
    }

    fun sendAction(action: String, value: String?) {
        Log.d("DolphinService", "Sending action: \$action, value: \$value")
        try {
            val json = JSONObject()
            json.put("action", action)
            json.put("value", value ?: "")
            json.put("timestamp", System.currentTimeMillis())

            // Broadcast locally so any registered receiver (BLE, WebSocket, etc.) can pick it up
            val intent = android.content.Intent("io.dolphin.ACTION_EVENT")
            intent.putExtra("payload", json.toString())
            intent.setPackage(packageName)
            sendBroadcast(intent)
        } catch (e: Exception) {
            Log.e("DolphinService", "Failed to send action", e)
        }
    }
}
`);

        this._write(`app/src/main/java/${pkgDir}/MainActivity.kt`, `package ${pkg}

import android.os.Bundle
import android.util.Log
import android.view.WindowManager
import android.app.KeyguardManager
import android.os.Build
import android.widget.Toast
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.content.Context
import android.content.pm.PackageManager
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.drawerlayout.widget.DrawerLayout
import com.google.android.material.navigation.NavigationView
import io.dolphin.runtime.DolphinRuntime
import io.dolphin.runtime.DolphinBackgroundService
import android.content.Intent
import ${pkg}.BuildConfig
import android.view.Gravity
import android.view.ViewGroup

class MainActivity : AppCompatActivity() {
    private lateinit var runtime: DolphinRuntime
    private lateinit var drawerLayout: DrawerLayout
    private lateinit var contentContainer: android.widget.FrameLayout
    private lateinit var navigationView: android.widget.FrameLayout
    private var isTorchOn = false
    private var flashCameraId: String? = null
    private val screenHistory = mutableListOf<String>()
    private var currentScreen = "Home"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        
        // Root Layout with Drawer
        drawerLayout = DrawerLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        setContentView(drawerLayout)
        
        // Content container for screens
        contentContainer = android.widget.FrameLayout(this).apply {
            layoutParams = DrawerLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        drawerLayout.addView(contentContainer)
        
        // NavigationView for Drawer
        navigationView = android.widget.FrameLayout(this).apply {
            layoutParams = DrawerLayout.LayoutParams(
                (300 * resources.displayMetrics.density).toInt(),
                ViewGroup.LayoutParams.MATCH_PARENT,
                Gravity.START
            )
            setBackgroundColor(android.graphics.Color.WHITE)
            isClickable = true
        }
        drawerLayout.addView(navigationView)

        // WAKE UP DEVICE ON CALL
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
            val keyguardManager = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
            keyguardManager.requestDismissKeyguard(this, null)
        } else {
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD or
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            )
        }

        runtime = DolphinRuntime(this)

        runtime.onAction = { action, value ->
            Log.d("MainActivity", "⚡ onAction received: action=\$action value=\$value")
            if (action.startsWith("nav:") || action.startsWith("tab:")) {
                val screenName = action.substringAfter(":")
                runOnUiThread {
                    try {
                        val targetScreen = if (screenName == "back") {
                            if (screenHistory.isNotEmpty()) {
                                screenHistory.removeAt(screenHistory.size - 1)
                            } else {
                                "Home"
                            }
                        } else {
                            if (currentScreen != "back" && currentScreen != screenName) {
                                screenHistory.add(currentScreen)
                            }
                            screenName
                        }

                        currentScreen = targetScreen
                        Toast.makeText(this@MainActivity, "Navigate → \$targetScreen", Toast.LENGTH_SHORT).show()
                        
                        val newView = runtime.buildScreen(targetScreen)
                        val oldView = if (contentContainer.childCount > 0) contentContainer.getChildAt(0) else null
                        
                        contentContainer.addView(newView)
                        newView.post {
                            oldView?.let { contentContainer.removeView(it) }
                        }
                        drawerLayout.closeDrawers()
                    } catch (e: Exception) {
                        Log.e("MainActivity", "Failed to navigate: \${e.message}")
                        Toast.makeText(this@MainActivity, "Screen not found: \$screenName", Toast.LENGTH_SHORT).show()
                    }
                }
            } else if (action == "drawer:open") {
                runOnUiThread {
                    if (runtime.getScreenNames().contains("MainDrawer")) {
                        val drawerView = runtime.buildScreen("MainDrawer")
                        navigationView.removeAllViews()
                        navigationView.addView(drawerView)
                    }
                    drawerLayout.openDrawer(Gravity.START)
                }
            } else {
                when(action) {
                    "TOGGLE_FLASH" -> toggleFlash((value?.toString()?.toBoolean() ?: false))
                    "OPEN_CAMERA" -> checkCameraPermission()
                    "OPEN_CAMERA_APP" -> {
                        try {
                            val intent = android.content.Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE)
                            startActivity(intent)
                        } catch (e: Exception) {
                            Toast.makeText(this@MainActivity, "Camera App not found", Toast.LENGTH_SHORT).show()
                        }
                    }
                    "simulateAudioCall" -> {
                        val intent = Intent(this@MainActivity, DolphinBackgroundService::class.java).apply {
                            putExtra("action", "SIMULATE_EVENT")
                            putExtra("type", "CALL")
                            putExtra("from", "+977 9800000000")
                        }
                        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                            startForegroundService(intent)
                        } else {
                            startService(intent)
                        }
                        Toast.makeText(this@MainActivity, "Simulating Audio Call...", Toast.LENGTH_SHORT).show()
                    }
                    "simulateVideoCall" -> {
                        val intent = Intent(this@MainActivity, DolphinBackgroundService::class.java).apply {
                            putExtra("action", "SIMULATE_EVENT")
                            putExtra("type", "VIDEO_CALL")
                            putExtra("from", "Dolphin Video")
                        }
                        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                            startForegroundService(intent)
                        } else {
                            startService(intent)
                        }
                        Toast.makeText(this@MainActivity, "Simulating Video Call...", Toast.LENGTH_SHORT).show()
                    }
                    "simulateSms" -> {
                        val intent = Intent(this@MainActivity, DolphinBackgroundService::class.java).apply {
                            putExtra("action", "SIMULATE_EVENT")
                            putExtra("type", "SMS")
                            putExtra("from", "Dolphin Team")
                            putExtra("message", "Hi from Dolphin Native! 🌊")
                        }
                        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                            startForegroundService(intent)
                        } else {
                            startService(intent)
                        }
                        Toast.makeText(this@MainActivity, "Simulating SMS...", Toast.LENGTH_SHORT).show()
                    }
                }
            }
        }

        // AUTO-REQUEST ON START
        checkCameraPermission()

        try {
            val bytes = assets.open("app.dolp").readBytes()
            runtime.loadFromBytes(bytes)
            
            val action = intent?.getStringExtra("action")
            if (action == "incoming_call") {
                handleIntent(intent)
            } else {
                val newView = runtime.buildEntryScreen()
                contentContainer.removeAllViews()
                contentContainer.addView(newView)
                
                // Initialize Drawer content if available
                if (runtime.getScreenNames().contains("MainDrawer")) {
                    val drawerView = runtime.buildScreen("MainDrawer")
                    navigationView.removeAllViews()
                    navigationView.addView(drawerView)
                }
            }
        } catch (e: Exception) {
            Toast.makeText(this, "Dolphin: \${e.message}", Toast.LENGTH_LONG).show()
        }
        if (BuildConfig.DEBUG) {
            runtime.connectDevServer("${this.devHost}", ${this.devPort}) { patchType, screenName ->
                runOnUiThread {
                    try {
                        if (patchType == "NAVIGATE_TO") {
                            val target = screenName ?: "${this.entryScreen}"
                            currentScreen = target
                            val newView = runtime.buildScreen(target)
                            val oldView = if (contentContainer.childCount > 0) contentContainer.getChildAt(0) else null
                            contentContainer.addView(newView)
                            newView.post {
                                oldView?.let { contentContainer.removeView(it) }
                            }
                            drawerLayout.closeDrawers()
                        } else if (patchType == "OPEN_DRAWER") {
                            val drawerName = screenName ?: "MainDrawer"
                            if (runtime.getScreenNames().contains(drawerName)) {
                                val drawerView = runtime.buildScreen(drawerName)
                                navigationView.removeAllViews()
                                navigationView.addView(drawerView)
                            }
                            drawerLayout.openDrawer(Gravity.START)
                        } else if (screenName == "MainDrawer") {
                            if (runtime.getScreenNames().contains("MainDrawer")) {
                                val drawerView = runtime.buildScreen("MainDrawer")
                                navigationView.removeAllViews()
                                navigationView.addView(drawerView)
                            }
                        } else if (patchType == "FULL_RELOAD") {
                            val target = currentScreen
                            val newView = runtime.buildScreen(target)
                            val oldView = if (contentContainer.childCount > 0) contentContainer.getChildAt(0) else null
                            contentContainer.addView(newView)
                            newView.post {
                                oldView?.let { contentContainer.removeView(it) }
                            }
                            if (runtime.getScreenNames().contains("MainDrawer")) {
                                val drawerView = runtime.buildScreen("MainDrawer")
                                navigationView.removeAllViews()
                                navigationView.addView(drawerView)
                            }
                        } else {
                            val target = screenName ?: currentScreen
                            if (target == currentScreen) {
                                val newView = runtime.buildScreen(target)
                                val oldView = if (contentContainer.childCount > 0) contentContainer.getChildAt(0) else null
                                contentContainer.addView(newView)
                                newView.post {
                                    oldView?.let { contentContainer.removeView(it) }
                                }
                            }
                        }
                    }
                    catch (e: Exception) { Toast.makeText(this, "Patch: \${e.message}", Toast.LENGTH_SHORT).show() }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(intent: Intent?) {
        val action = intent?.getStringExtra("action")
        if (action == "incoming_call") {
            runOnUiThread {
                try {
                    val newView = runtime.buildScreen("IncomingCall")
                    val oldView = if (contentContainer.childCount > 0) contentContainer.getChildAt(0) else null
                    contentContainer.addView(newView)
                    oldView?.let { contentContainer.removeView(it) }
                } catch (e: Exception) {
                    Log.e("MainActivity", "Failed to navigate to IncomingCall: \${e.message}")
                }
            }
        }
    }

    private fun toggleFlash(shouldOn: Boolean) {
        val cameraManager = getSystemService(Context.CAMERA_SERVICE) as CameraManager
        try {
            if (flashCameraId == null) {
                for (id in cameraManager.cameraIdList) {
                    val hasFlash = cameraManager.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) ?: false
                    if (hasFlash) {
                        flashCameraId = id
                        break
                    }
                }
            }

            val finalId = flashCameraId ?: cameraManager.cameraIdList[0]
            cameraManager.setTorchMode(finalId, shouldOn)
            isTorchOn = shouldOn
        } catch (e: Exception) {
            Toast.makeText(this, "Flash error: \${e.message}", Toast.LENGTH_SHORT).show()
        }
    }

    private fun checkCameraPermission() {
        if (ContextCompat.checkSelfPermission(this, android.Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, arrayOf(android.Manifest.permission.CAMERA), 101)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 101) {
            if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                Toast.makeText(this, "Hardware access granted", Toast.LENGTH_SHORT).show()
            } else {
                Toast.makeText(this, "Hardware access denied", Toast.LENGTH_SHORT).show()
            }
        }
    }

    override fun onBackPressed() {
        if (drawerLayout.isDrawerOpen(Gravity.START)) {
            drawerLayout.closeDrawer(Gravity.START)
        } else if (screenHistory.isNotEmpty()) {
            val prevScreen = screenHistory.removeAt(screenHistory.size - 1)
            runOnUiThread {
                try {
                    currentScreen = prevScreen
                    val newView = runtime.buildScreen(prevScreen)
                    val oldView = if (contentContainer.childCount > 0) contentContainer.getChildAt(0) else null
                    contentContainer.addView(newView)
                    newView.post {
                        oldView?.let { contentContainer.removeView(it) }
                    }
                } catch (e: Exception) {
                    Log.e("MainActivity", "Failed to navigate back: \${e.message}")
                }
            }
        } else {
            super.onBackPressed()
        }
    }

    override fun onDestroy() { super.onDestroy(); runtime.disconnectDevServer() }
}
`);

        this._write('app/src/main/res/values/themes.xml',
`<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.DolphinApp" parent="Theme.MaterialComponents.DayNight.NoActionBar">
        <item name="colorPrimary">#1E88E5</item>
        <item name="colorPrimaryVariant">#1565C0</item>
        <item name="colorOnPrimary">#FFFFFF</item>
        <item name="colorSecondary">#00ACC1</item>
        <item name="android:windowBackground">#FFFFFF</item>
    </style>
</resources>
`);
        this._write('app/src/main/res/values/strings.xml',
`<?xml version="1.0" encoding="utf-8"?>
<resources><string name="app_name">${this.appName}</string></resources>
`);
        this._write('app/proguard-rules.pro', '-keep class io.dolphin.runtime.** { *; }\n');
        this._log('   ✅ Android project generated');
    }

    _copyRuntimeFiles() {
        const destDir = path.join(this.projectDir, 'app/src/main/java/io/dolphin/runtime');
        fs.readdirSync(DOLPHIN_RUNTIME_DIR).forEach(f => {
            if (f.endsWith('.kt')) {
                const src = path.join(DOLPHIN_RUNTIME_DIR, f);
                const dst = path.join(destDir, f);
                fs.copyFileSync(src, dst);
                this._log(`   ✅ ${f}`);
            }
        });
        
        // Copy hardware directory
        const hwSrc = path.join(DOLPHIN_RUNTIME_DIR, 'hardware');
        const hwDst = path.join(destDir, 'hardware');
        if (fs.existsSync(hwSrc)) {
            if (!fs.existsSync(hwDst)) fs.mkdirSync(hwDst, { recursive: true });
            fs.readdirSync(hwSrc).forEach(f => {
                if (f.endsWith('.kt')) {
                    fs.copyFileSync(path.join(hwSrc, f), path.join(hwDst, f));
                    this._log(`   ✅ hardware/${f}`);
                }
            });
        }

        // Copy plugin directory
        const pluginSrc = path.join(DOLPHIN_RUNTIME_DIR, 'plugin');
        const pluginDst = path.join(destDir, 'plugin');
        if (fs.existsSync(pluginSrc)) {
            if (!fs.existsSync(pluginDst)) fs.mkdirSync(pluginDst, { recursive: true });
            fs.readdirSync(pluginSrc).forEach(f => {
                if (f.endsWith('.kt')) {
                    fs.copyFileSync(path.join(pluginSrc, f), path.join(pluginDst, f));
                    this._log(`   ✅ plugin/${f}`);
                }
            });
        }
    }

    _embedBundle() {
        const dst = path.join(this.projectDir, 'app/src/main/assets/app.dolp');
        fs.copyFileSync(this.dolpBundle, dst);
        this._log(`   ✅ app.dolp (${fs.statSync(dst).size} bytes)`);
    }

    async _runGradle() {
        const isWin  = os.platform() === 'win32';
        let gradle = isWin ? 'gradlew.bat' : './gradlew';
        
        // ── KEY FIX: Support system Gradle as fallback ──────────────
        const dolphinGradle = path.join(os.homedir(), '.dolphin', 'gradle-8.5', 'gradle-8.5', 'bin', isWin ? 'gradle.bat' : 'gradle');
        if (fs.existsSync(dolphinGradle)) {
            gradle = `"${dolphinGradle}"`;
            this._log(`   ✅ Using Dolphin Gradle: ${dolphinGradle}`);
        }

        const task   = this.release ? 'assembleRelease' : 'assembleDebug';

        return new Promise((resolve, reject) => {
            // Clean first to ensure fresh build with updated runtime code
            console.log(`\n  🧹 Cleaning previous build...`);
            const env  = { ...process.env, ANDROID_HOME: this.androidHome };
            const cleanProc = spawn(gradle, ['clean', '--no-daemon'], {
                cwd: this.projectDir, env, shell: true,
                stdio: ['ignore', 'pipe', 'pipe']
            });
            cleanProc.on('close', (cleanCode) => {
                if (cleanCode !== 0) {
                    console.log('  ⚠️  Clean failed, continuing with build anyway');
                }
                console.log(`\n  ⚙️  ${gradle} ${task}`);
                const proc = spawn(gradle, [task, '--no-daemon'], {
                    cwd: this.projectDir, env, shell: true,
                    stdio: this.verbose ? 'inherit' : ['ignore', 'pipe', 'pipe']
                });
                let stderr = '';
                if (!this.verbose) {
                    proc.stdout?.on('data', () => process.stdout.write('.'));
                    proc.stderr?.on('data', d => { stderr += d; });
                }
                proc.on('close', code => {
                    if (!this.verbose) process.stdout.write('\n');
                    if (code !== 0) {
                        console.error('\n  ❌ Gradle build failed:');
                        console.error(stderr.slice(-3000));
                        reject(new Error(`Gradle exited with code ${code}`));
                        return;
                    }
                    const variant = this.release ? 'release' : 'debug';
                    const apk = path.join(
                        this.projectDir, 'app', 'build', 'outputs', 'apk', variant, `app-${variant}.apk`
                    );
                    if (!fs.existsSync(apk)) { reject(new Error(`APK not found: ${apk}`)); return; }
                    resolve(apk);
                });
            });
        });
    }

    _copyApk(apkPath) {
        const distDir = path.resolve(process.cwd(), 'dist');
        fs.mkdirSync(distDir, { recursive: true });
        const out = path.join(distDir, `${this.appName.replace(/\s+/g, '-')}-${this.versionName}.apk`);
        fs.copyFileSync(apkPath, out);
        return out;
    }

    async _installAndRun(apkPath) {
        this._step('Installing APK and launching app...');
        try {
            execSync(`adb install -r "${apkPath}"`, { stdio: 'inherit' });
            this._log(`   🚀 Launching ${this.packageName}...`);
            execSync(`adb shell am start -S -n ${this.packageName}/.MainActivity`, { stdio: 'inherit' });
            
            // Auto-setup adb reverse for hot patching
            execSync(`adb reverse tcp:${this.devPort} tcp:${this.devPort}`, { stdio: 'inherit' });
            this._log(`   🔌 adb reverse tcp:${this.devPort} set`);
        } catch (err) {
            this._log('   ⚠️  Auto-run failed. Is your device connected via USB?');
        }
    }

    _download(url, dest) {
        return new Promise((resolve, reject) => {
            const file = fs.createWriteStream(dest);
            const req  = (u) => https.get(u, res => {
                if (res.statusCode === 301 || res.statusCode === 302) return req(res.headers.location);
                res.pipe(file);
                file.on('finish', () => file.close(resolve));
            }).on('error', err => { fs.unlink(dest, () => {}); reject(err); });
            req(url);
        });
    }

    _write(rel, content) {
        const full = path.join(this.projectDir, rel);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content.replace(/\r\n/g, '\n'));
    }

    _step(msg) { console.log(`\n  ▶  ${msg}`); }
    _log(msg)  { console.log(msg); }
    _fatal(msg) { console.error(`\n  ❌ ${msg}\n`); process.exit(1); }
}

module.exports = { AndroidBuilder };
