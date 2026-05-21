'use strict';

/**
 * 🌊 Dolphin Hardware API
 *
 * JavaScript-side hardware API for Dolphin apps.
 * These calls are serialized to binary and sent to the Android/iOS runtime.
 *
 * Usage in app.js:
 *   const { Camera, GPS, WebRTC, Sensor, Mic, Bluetooth } = require('dolphinjs/hardware');
 *
 *   GPS.watch(loc => console.log(loc.lat, loc.lng));
 *   Camera.takePicture().then(path => console.log(path));
 *   const peer = WebRTC.createPeer({ iceServers: [...] });
 */

// Hardware API command codes (extend binary protocol 0x10–0x3F range)
const HW_CMD = {
    // Camera
    CAMERA_OPEN:        0x20,
    CAMERA_CLOSE:       0x21,
    CAMERA_TAKE_PHOTO:  0x22,
    CAMERA_START_VIDEO: 0x23,
    CAMERA_STOP_VIDEO:  0x24,
    CAMERA_SWITCH:      0x25,  // front/back

    // GPS / Location
    GPS_GET:            0x30,
    GPS_WATCH:          0x31,
    GPS_STOP:           0x32,

    // WebRTC
    WEBRTC_CREATE_PEER: 0x40,
    WEBRTC_OFFER:       0x41,
    WEBRTC_ANSWER:      0x42,
    WEBRTC_ICE:         0x43,
    WEBRTC_HANGUP:      0x44,
    WEBRTC_LOCAL_STREAM:0x45,

    // Microphone / Audio
    MIC_START:          0x50,
    MIC_STOP:           0x51,

    // Sensors
    SENSOR_ACCEL:       0x60,
    SENSOR_GYRO:        0x61,
    SENSOR_COMPASS:     0x62,
    SENSOR_BARO:        0x63,
    SENSOR_LIGHT:       0x64,
    SENSOR_PROX:        0x65,
    SENSOR_STOP:        0x6F,

    // Bluetooth
    BT_SCAN:            0x70,
    BT_CONNECT:         0x71,
    BT_SEND:            0x72,
    BT_DISCONNECT:      0x73,

    // NFC
    NFC_READ:           0x80,
    NFC_WRITE:          0x81,

    // Vibration / Haptics
    VIBRATE:            0x90,
    HAPTIC:             0x91,

    // Flash / Torch
    TORCH_ON:           0xA0,
    TORCH_OFF:          0xA1,

    // Battery / Device info
    BATTERY_LEVEL:      0xB0,
    DEVICE_INFO:        0xB1,

    // Clipboard
    CLIPBOARD_WRITE:    0xC0,
    CLIPBOARD_READ:     0xC1,

    // File system
    FILE_PICK:          0xD0,
    FILE_SAVE:          0xD1,
    FILE_READ:          0xD2,
    FILE_WRITE:         0xD3,
};

// Event codes sent FROM device TO dev server
const HW_EVENT = {
    CAMERA_PHOTO_READY:  0x20,
    CAMERA_FRAME:        0x21,
    GPS_UPDATE:          0x30,
    GPS_ERROR:           0x31,
    WEBRTC_OFFER:        0x40,
    WEBRTC_ANSWER:       0x41,
    WEBRTC_ICE:          0x42,
    WEBRTC_CONNECTED:    0x43,
    WEBRTC_DISCONNECTED: 0x44,
    WEBRTC_FRAME:        0x45,
    MIC_DATA:            0x50,
    SENSOR_DATA:         0x60,
    BT_DEVICE:           0x70,
    BT_DATA:             0x72,
    NFC_TAG:             0x80,
    ERROR:               0xFF,
};

/** Build a hardware API call binary message */
function buildHWCall(cmd, params = {}) {
    const json    = JSON.stringify(params);
    const jsonBuf = Buffer.from(json, 'utf8');
    const msg     = Buffer.alloc(1 + 1 + 4 + jsonBuf.length);
    let off = 0;
    msg.writeUInt8(0x10, off++);         // outer CMD = HW_CALL
    msg.writeUInt8(cmd,  off++);         // hardware sub-command
    msg.writeUInt32LE(jsonBuf.length, off); off += 4;
    jsonBuf.copy(msg, off);
    return msg;
}

/** Parse hardware event from device */
function parseHWEvent(buf) {
    if (buf.length < 6) throw new Error('HW event too short');
    const outerCmd = buf.readUInt8(0);   // should be 0x11 (HW_EVENT)
    const hwEvent  = buf.readUInt8(1);   // HW_EVENT code
    const payLen   = buf.readUInt32LE(2);
    const payload  = buf.slice(6, 6 + payLen);
    let   data     = {};
    try { data = JSON.parse(payload.toString('utf8')); } catch {}
    return { outerCmd, event: hwEvent, data };
}

// ─────────────────────────────────────────────────────────────
// HIGH-LEVEL JS API — used in app.js files
// ─────────────────────────────────────────────────────────────

/**
 * DolphinHardware — JS API surface
 * In dev mode, calls go through DevServer → Android Runtime.
 * In production, the .dolp bundle contains api call descriptors
 * and the runtime handles them natively.
 */
class DolphinHardware {
    constructor() {
        this._callbacks = new Map(); // event → [callbacks]
    }

    // ── Camera ──────────────────────────────────────────────

    Camera = {
        /** Take a still photo. Returns base64 JPEG via callback. */
        takePicture: (options = {}) => ({
            _hw: true, cmd: HW_CMD.CAMERA_TAKE_PHOTO,
            params: { quality: options.quality || 90, facing: options.facing || 'back' }
        }),

        /** Open camera stream (for live preview in a CameraView component) */
        open: (facing = 'back') => ({
            _hw: true, cmd: HW_CMD.CAMERA_OPEN,
            params: { facing, flash: 'auto' }
        }),

        close:      () => ({ _hw: true, cmd: HW_CMD.CAMERA_CLOSE,   params: {} }),
        switchFace: () => ({ _hw: true, cmd: HW_CMD.CAMERA_SWITCH,  params: {} }),
        startVideo: (options = {}) => ({ _hw: true, cmd: HW_CMD.CAMERA_START_VIDEO, params: options }),
        stopVideo:  () => ({ _hw: true, cmd: HW_CMD.CAMERA_STOP_VIDEO, params: {} }),
    };

    // ── GPS / Location ───────────────────────────────────────

    GPS = {
        /**
         * Get current location once.
         * Returns: { lat, lng, accuracy, altitude, speed, bearing, timestamp }
         */
        getLocation: (options = {}) => ({
            _hw: true, cmd: HW_CMD.GPS_GET,
            params: { accuracy: options.accuracy || 'high', timeout: options.timeout || 10000 }
        }),

        /**
         * Watch location continuously.
         * options.interval = ms between updates (default 1000)
         */
        watch: (options = {}) => ({
            _hw: true, cmd: HW_CMD.GPS_WATCH,
            params: { interval: options.interval || 1000, accuracy: options.accuracy || 'high' }
        }),

        stop: () => ({ _hw: true, cmd: HW_CMD.GPS_STOP, params: {} }),
    };

    // ── WebRTC ───────────────────────────────────────────────

    WebRTC = {
        /**
         * Create a peer connection.
         * iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
         */
        createPeer: (options = {}) => ({
            _hw: true, cmd: HW_CMD.WEBRTC_CREATE_PEER,
            params: {
                peerId:     options.peerId     || 'peer-' + Date.now(),
                iceServers: options.iceServers || [{ urls: 'stun:stun.l.google.com:19302' }],
                audio:      options.audio      !== false,
                video:      options.video      !== false,
            }
        }),

        /** Send SDP offer */
        offer: (peerId, sdp) => ({
            _hw: true, cmd: HW_CMD.WEBRTC_OFFER,
            params: { peerId, sdp }
        }),

        /** Send SDP answer */
        answer: (peerId, sdp) => ({
            _hw: true, cmd: HW_CMD.WEBRTC_ANSWER,
            params: { peerId, sdp }
        }),

        /** Send ICE candidate */
        ice: (peerId, candidate) => ({
            _hw: true, cmd: HW_CMD.WEBRTC_ICE,
            params: { peerId, candidate }
        }),

        hangup: (peerId) => ({
            _hw: true, cmd: HW_CMD.WEBRTC_HANGUP,
            params: { peerId }
        }),
    };

    // ── Microphone ───────────────────────────────────────────

    Mic = {
        start: (options = {}) => ({
            _hw: true, cmd: HW_CMD.MIC_START,
            params: { sampleRate: options.sampleRate || 44100, channels: options.channels || 1 }
        }),
        stop: () => ({ _hw: true, cmd: HW_CMD.MIC_STOP, params: {} }),
    };

    // ── Sensors ──────────────────────────────────────────────

    Sensor = {
        accelerometer: (interval = 100) => ({ _hw: true, cmd: HW_CMD.SENSOR_ACCEL, params: { interval } }),
        gyroscope:     (interval = 100) => ({ _hw: true, cmd: HW_CMD.SENSOR_GYRO,  params: { interval } }),
        compass:       (interval = 100) => ({ _hw: true, cmd: HW_CMD.SENSOR_COMPASS, params: { interval } }),
        barometer:     (interval = 500) => ({ _hw: true, cmd: HW_CMD.SENSOR_BARO,  params: { interval } }),
        light:         (interval = 500) => ({ _hw: true, cmd: HW_CMD.SENSOR_LIGHT, params: { interval } }),
        proximity:     ()               => ({ _hw: true, cmd: HW_CMD.SENSOR_PROX,  params: {} }),
        stop:          ()               => ({ _hw: true, cmd: HW_CMD.SENSOR_STOP,  params: {} }),
    };

    // ── Bluetooth ────────────────────────────────────────────

    Bluetooth = {
        scan:       (duration = 10000) => ({ _hw: true, cmd: HW_CMD.BT_SCAN,      params: { duration } }),
        connect:    (address)          => ({ _hw: true, cmd: HW_CMD.BT_CONNECT,   params: { address } }),
        send:       (address, data)    => ({ _hw: true, cmd: HW_CMD.BT_SEND,      params: { address, data } }),
        disconnect: (address)          => ({ _hw: true, cmd: HW_CMD.BT_DISCONNECT, params: { address } }),
    };

    // ── NFC ──────────────────────────────────────────────────

    NFC = {
        read:  ()     => ({ _hw: true, cmd: HW_CMD.NFC_READ,  params: {} }),
        write: (data) => ({ _hw: true, cmd: HW_CMD.NFC_WRITE, params: { data } }),
    };

    // ── Haptics / Vibration ───────────────────────────────────

    Haptic = {
        vibrate:  (ms = 100)    => ({ _hw: true, cmd: HW_CMD.VIBRATE, params: { ms } }),
        impact:   (style='medium') => ({ _hw: true, cmd: HW_CMD.HAPTIC, params: { style } }),
        success:  ()            => ({ _hw: true, cmd: HW_CMD.HAPTIC, params: { style: 'success' } }),
        error:    ()            => ({ _hw: true, cmd: HW_CMD.HAPTIC, params: { style: 'error' } }),
        warning:  ()            => ({ _hw: true, cmd: HW_CMD.HAPTIC, params: { style: 'warning' } }),
    };

    // ── Torch ────────────────────────────────────────────────

    Torch = {
        on:  () => ({ _hw: true, cmd: HW_CMD.TORCH_ON,  params: {} }),
        off: () => ({ _hw: true, cmd: HW_CMD.TORCH_OFF, params: {} }),
    };

    // ── Device ───────────────────────────────────────────────

    Device = {
        info:  ()           => ({ _hw: true, cmd: HW_CMD.DEVICE_INFO,   params: {} }),
        battery: ()         => ({ _hw: true, cmd: HW_CMD.BATTERY_LEVEL, params: {} }),
    };

    // ── Clipboard ────────────────────────────────────────────

    Clipboard = {
        write: (text)       => ({ _hw: true, cmd: HW_CMD.CLIPBOARD_WRITE, params: { text } }),
        read:  ()           => ({ _hw: true, cmd: HW_CMD.CLIPBOARD_READ,  params: {} }),
    };

    // ── File system ──────────────────────────────────────────

    File = {
        pick:  (types = []) => ({ _hw: true, cmd: HW_CMD.FILE_PICK,  params: { types } }),
        save:  (path, data) => ({ _hw: true, cmd: HW_CMD.FILE_SAVE,  params: { path, data } }),
        read:  (path)       => ({ _hw: true, cmd: HW_CMD.FILE_READ,  params: { path } }),
        write: (path, data) => ({ _hw: true, cmd: HW_CMD.FILE_WRITE, params: { path, data } }),
    };
}

const Hardware = new DolphinHardware();

module.exports = {
    Hardware,
    Camera:    Hardware.Camera,
    GPS:       Hardware.GPS,
    WebRTC:    Hardware.WebRTC,
    Mic:       Hardware.Mic,
    Sensor:    Hardware.Sensor,
    Bluetooth: Hardware.Bluetooth,
    NFC:       Hardware.NFC,
    Haptic:    Hardware.Haptic,
    Torch:     Hardware.Torch,
    Device:    Hardware.Device,
    Clipboard: Hardware.Clipboard,
    File:      Hardware.File,
    HW_CMD,
    HW_EVENT,
    buildHWCall,
    parseHWEvent,
};
