'use strict';

const { MAPPING_TABLE } = (() => {
    // Inline the mapping table for zero-dependency components
    const MAPPING_TABLE = {
        LIBRARIES: { FLUTTER: 0x06, MUI: 0x01, TAILWIND: 0x02, IOS: 0x04, ANDROID: 0x05, UNIVERSAL: 0xFF },
        COMPONENTS: {
            Button: 0x10, Card: 0x11, Container: 0x12, Column: 0x13,
            Row: 0x14, Stack: 0x15, Text: 0x16, Image: 0x17,
            TextField: 0x18, Slider: 0x19, Switch: 0x1A,
            Checkbox: 0x1B, Select: 0x1C, AppBar: 0x1D,
            ListView: 0x1E, GridView: 0x22, Modal: 0x20, Form: 0x21,
            Camera: 0x30, Microphone: 0x31, Location: 0x32, Bluetooth: 0x33, Haptics: 0x34,
            Battery: 0x35, Sensors: 0x36, WebRTCVideo: 0x37, WebRTCAudio: 0x38
        },
        ANIMATIONS: { none: 0x00, fade: 0x01, slide: 0x02, scale: 0x03, rotate: 0x04, bounce: 0x05 }
    };
    return { MAPPING_TABLE };
})();

/**
 * Factory for creating Titan 16-byte binary schemas directly.
 * This is the "Component Library" of the Dolphin Mobile Platform.
 * Each component is pre-wired to the 16-byte format.
 */

let _importer = null;
function _getImporter() {
    if (_importer) return _importer;
    try {
        const Importer = require('../ui/UniversalUIImporter');
        _importer = new Importer();
    } catch (e) {
        // Fallback for environments where require('../ui/...') fails
        _importer = {
            importSchema: (s) => _makeBinary(0x12, { ...s }) // basic fallback
        };
    }
    return _importer;
}

function _makeBinary(compCode, opts = {}) {
    const bin = new Uint8Array(16);
    bin[1] = compCode;
    bin[15] = 0x00; // Signature disabled to allow UI flags
    return bin;
}

/**
 * 🔘 Button Component
 */
function Button(opts = {}) {
    return { type: 'Button', ...opts };
}

/**
 * 🃏 Card Component
 */
function Card(opts = {}) {
    return { type: 'Card', ...opts };
}

/**
 * 📦 Container Component
 */
function Container(opts = {}) {
    return { type: 'Container', ...opts };
}

/**
 * 🔤 Text Component
 */
function Text(opts = {}) {
    return { type: 'Text', ...opts };
}

/**
 * 🖼️ Image Component
 */
function Image(opts = {}) {
    return { type: 'Image', ...opts };
}

/**
 * ⬛ Row Component
 */
function Row(opts = {}) {
    return { type: 'Row', ...opts };
}

/**
 * ⬜ Column Component
 */
function Column(opts = {}) {
    return { type: 'Column', ...opts };
}

/**
 * 🔲 AppBar Component
 */
function AppBar(opts = {}) {
    return { type: 'AppBar', ...opts };
}

/**
 * ⌨️ TextField Component
 */
function TextField(opts = {}) {
    return { type: 'TextField', ...opts };
}

/**
 * 📻 Switch Component
 */
function Switch(opts = {}) {
    return { type: 'Switch', ...opts };
}

/**
 * 🎚️ Slider Component
 */
function Slider(opts = {}) {
    return { type: 'Slider', ...opts };
}

/**
 * ☑️ Checkbox Component
 */
function Checkbox(opts = {}) {
    return { type: 'Checkbox', ...opts };
}

/**
 * 🔽 Select Component
 */
function Select(opts = {}) {
    return { type: 'Select', ...opts };
}

/**
 * 🔘 Radio Component
 */
function Radio(opts = {}) {
    return { type: 'Radio', ...opts };
}

/**
 * 📁 FileUpload Component
 */
function FileUpload(opts = {}) {
    return { type: 'FileUpload', ...opts };
}

function Modal(opts = {}) {
    return { type: 'Modal', ...opts };
}

function ListView(opts = {}) {
    return { type: 'ListView', ...opts };
}

function GridView(opts = {}) {
    return { type: 'GridView', ...opts };
}

/**
 * 📷 Camera Component
 */
function Camera(opts = {}) { return { type: 'Camera', ...opts }; }

/**
 * 🎤 Microphone Component
 */
function Microphone(opts = {}) { return { type: 'Microphone', ...opts }; }

/**
 * 📍 Location Component
 */
function Location(opts = {}) { return { type: 'Location', ...opts }; }

/**
 * 🦷 Bluetooth Component
 */
function Bluetooth(opts = {}) { return { type: 'Bluetooth', ...opts }; }

/**
 * 📳 Haptics Component
 */
function Haptics(opts = {}) { return { type: 'Haptics', ...opts }; }

/**
 * 🔋 Battery Status Component
 */
function Battery(opts = {}) { return { type: 'Battery', ...opts }; }

/**
 * 🧭 Sensors Component
 */
function Sensors(opts = {}) { return { type: 'Sensors', ...opts }; }

/**
 * 📹 WebRTC Video Chat Component
 */
function WebRTCVideo(opts = {}) { return { type: 'WebRTCVideo', ...opts }; }

/**
 * 🎧 WebRTC Audio Component
 */
function WebRTCAudio(opts = {}) { return { type: 'WebRTCAudio', ...opts }; }

/**
 * Compose multiple components into a single screen schema.
 * @param {...object} components 
 * @returns {object} A root Container schema
 */
function compose(...components) {
    return {
        type: 'Column',
        children: components.flat()
    };
}

/**
 * Get total binary size (legacy utility)
 */
function getBinarySize(composed) {
    if (composed instanceof Uint8Array) return composed.length;
    if (Array.isArray(composed)) return composed.length * 16;
    return 0;
}

/**
 * 🌍 NativeUI Component
 * Universal wrapper for Flutter, Tailwind, Bootstrap, or Raw HTML.
 */
function NativeUI(content, opts = {}) {
    // If it's a string, treat as CSS classes or HTML
    if (typeof content === 'string') {
        const isHTML = /<[a-z][\s\S]*>/i.test(content);
        if (isHTML) {
            return { type: 'Container', html: content, ...opts };
        } else {
            return { type: 'Container', className: content, ...opts };
        }
    }

    // If it's an object, treat as Flutter-style schema
    if (typeof content === 'object') {
        return { ...content, ...opts };
    }
}

module.exports = {
    // Components
    Button, Card, Container, Text, Image,
    ListView, Row, Column, AppBar,
    TextField, Switch, Slider, Checkbox, Select, Radio, FileUpload, Modal, GridView,
    Camera, Microphone, Location, Bluetooth, Haptics,
    Battery, Sensors, WebRTCVideo, WebRTCAudio,
    NativeUI,

    // Utilities
    compose,
    getBinarySize,

    // Raw binary factory (for advanced users)
    _makeBinary
};
