'use strict';

/**
 * 🌊 Dolphin CLI — Main Dispatcher
 * Parses process.argv and routes to the correct command handler.
 *
 * Called by: bin/dolphin.js
 */

const { cmdInit, cmdDev, cmdBuild, cmdInspect, cmdAndroid, showHelp } = require('./commands');

// ── Optional: enable JSX via Babel if installed ───────────────────────────────
try {
    require('@babel/register')({
        presets: [],
        plugins: ['@babel/plugin-transform-react-jsx'],
        extensions: ['.js', '.jsx'],
    });
    // Stub React.createElement so Babel output doesn't crash at runtime
    global.React = {
        createElement(type, props, ...children) {
            return {
                $$typeof: Symbol.for('react.element'),
                type,
                props: { ...props, children },
            };
        },
    };
} catch (e) {
    // @babel/register not installed — JSX files won't be transpiled
}

// ── Parse argv ────────────────────────────────────────────────────────────────
const [,, command, sub, ...rest] = process.argv;
const allArgs = [sub, ...rest].filter(Boolean);

let version = '1.0.0';
try { version = require('../../package.json').version; } catch (e) {}

// ── Dispatch ──────────────────────────────────────────────────────────────────
switch (command) {
    case 'init':    cmdInit(sub);              break;
    case 'dev':     cmdDev(allArgs);           break;
    case 'build':   cmdBuild(allArgs);         break;
    case 'inspect': cmdInspect(sub);           break;
    case 'android': cmdAndroid(sub, rest);     break;
    default:        showHelp(version);         break;
}
