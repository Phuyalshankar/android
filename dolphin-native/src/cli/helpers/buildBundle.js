'use strict';

/**
 * 🌊 Dolphin — Build Bundle Helper
 * Shared utility used by `dev` and `build` commands.
 * Loads the app entry file, serializes all screens/components into
 * the Dolphin Binary Protocol (.dolp) buffer.
 */

const { DolphinBinaryProtocol } = require('../../protocol/DolphinBinaryProtocol');

/**
 * Build a .dolp bundle from the given app entry file.
 *
 * @param {string} appPath   - Absolute path to app.js / app.jsx
 * @param {object} config    - dolphin.config.js contents
 * @returns {{ buffer, screens, entry, actionHandler, appInstance }}
 */
function buildBundle(appPath, config) {
    const app = require(appPath);

    // Support both: DolphinApp instance (export app) or pre-built bundle (export app.build())
    const isInstance = app && app.constructor && app.constructor.name === 'DolphinApp';
    const appBundle  = isInstance ? app.build() : app;

    const protocol   = new DolphinBinaryProtocol();

    console.log('   🔍 App screens:', Object.keys(appBundle.screens || {}));

    const screens    = [];
    const components = [];
    let   compOffset = 0;

    for (const [name, screen] of Object.entries(appBundle.screens || {})) {
        console.log(`   🔍 Screen "${name}":`, {
            binaryType:    screen.binaryType,
            binaryIsBuffer: Buffer.isBuffer(screen.binary),
            binaryIsArray:  Array.isArray(screen.binary),
            binaryLength:   screen.binary
                ? (Buffer.isBuffer(screen.binary) ? screen.binary.length : screen.binary.length)
                : 0,
            rawDataLength: screen.rawData ? screen.rawData.length : 0,
        });

        const screenComps = [];

        if (Array.isArray(screen.binary)) {
            screen.binary.forEach(bin => {
                if (bin && bin.length >= 16) {
                    components.push(Buffer.from(bin.slice(0, 16)));
                    screenComps.push(Buffer.from(bin.slice(0, 16)));
                }
            });
        } else if (Buffer.isBuffer(screen.binary)) {
            for (let i = 0; i < screen.binary.length; i += 16) {
                if (i + 16 <= screen.binary.length) {
                    const chunk = screen.binary.slice(i, i + 16);
                    components.push(chunk);
                    screenComps.push(chunk);
                }
            }
        }

        screens.push({
            name,
            data:            screen.rawData || Buffer.alloc(0),
            componentOffset: compOffset,
            components:      screenComps,
        });
        compOffset += screenComps.length;

        console.log(`   📱 "${name}": ${screenComps.length} components`);
    }

    console.log(`   📦 Total: ${screens.length} screens, ${components.length} components`);

    return {
        buffer: protocol.serialize({
            screens,
            components,
            entry:  appBundle.entry,
            drawer: appBundle.drawer,
            flags:  appBundle.flags || 0,
        }),
        screens,
        entry:         appBundle.entry,
        actionHandler: appBundle.__actionHandler,
        appInstance:   isInstance ? app : null,
    };
}

module.exports = { buildBundle };
