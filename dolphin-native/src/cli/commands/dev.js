'use strict';

/**
 * 🌊 Dolphin CLI — `dev` command
 * Start the hot-binary-patch dev server.
 *
 * Usage: dolphin dev
 */

const path = require('path');
const fs   = require('fs');
const { DevServer }   = require('../../runtime/DevServer');
const { buildBundle } = require('../helpers/buildBundle');

// ── ADB reverse helper ────────────────────────────────────────────────────────
function setupAdbReverse(port) {
    try {
        const { execSync } = require('child_process');
        execSync(`adb reverse tcp:${port} tcp:${port}`, { stdio: 'ignore' });
        console.log(`   🔌 adb reverse tcp:${port} established (USB)`);
    } catch (e) {
        // Silently ignore — no ADB or no device connected
    }
}

// ── Resolve config & entry path ───────────────────────────────────────────────
function resolveProjectPaths(cwd) {
    const possibleConfigs = [
        path.resolve(cwd, 'dolphin.config.js'),
        path.resolve(cwd, 'dolphin-native', 'dolphin.config.js'),
        path.resolve(__dirname, '../../../dolphin.config.js')
    ];
    const configPath = possibleConfigs.find(p => fs.existsSync(p));

    if (!configPath) {
        console.error('❌  dolphin.config.js not found. Are you in a Dolphin project?');
        process.exit(1);
    }

    const projectRoot = path.dirname(configPath);
    const entryPaths = [
        path.resolve(projectRoot, 'app.jsx'),
        path.resolve(projectRoot, 'app.js'),
        path.resolve(projectRoot, 'DemoApp', 'app.jsx'),
        path.resolve(projectRoot, 'DemoApp', 'app.js')
    ];
    const appPath = entryPaths.find(p => fs.existsSync(p));
    if (!appPath) {
        console.error('❌  app.js or app.jsx not found. Please create an entry file.');
        process.exit(1);
    }

    return { configPath, appPath };
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function cmdDev(args) {
    const cwd = process.cwd();
    const { configPath, appPath } = resolveProjectPaths(cwd);
    const config = require(configPath);

    let bundleResult  = buildBundle(appPath, config);
    let bundle        = bundleResult.buffer;
    let actionHandler = bundleResult.actionHandler;
    let appInstance   = bundleResult.appInstance;

    const port = config.dev?.port || 7788;
    setupAdbReverse(port);

    const server = new DevServer({
        host:     config.dev?.host || '0.0.0.0',
        port,
        httpPort: config.dev?.httpPort || 7787,
        watchDir: cwd,
    });

    // Device connection log
    server.server.on('connection', ({ id, ip }) => {
        console.log(`   📱 \x1b[32mDevice Linked:\x1b[0m ${id} @ ${ip}`);
    });

    if (appInstance) appInstance.attachDevServer(server);

    server.on('ready', () => {
        console.log('📦 Sending initial bundle to connected devices...');
        server.pushReload(bundle);
    });

    // ── Hot-reload on file change (debounced 200ms) ───────────────────────────
    let rebuildTimer = null;
    server.on('fileChanged', ({ file }) => {
        clearTimeout(rebuildTimer);
        rebuildTimer = setTimeout(() => {
            console.log(`  🔄 Rebuilding: ${file}`);
            try {
                // Bust require cache for all project & src files
                const cwdNorm = cwd.replace(/\\/g, '/').toLowerCase();
                Object.keys(require.cache).forEach(k => {
                    const n = k.replace(/\\/g, '/').toLowerCase();
                    if (n.startsWith(cwdNorm) || n.includes('/src/')) {
                        delete require.cache[k];
                    }
                });

                bundleResult  = buildBundle(appPath, config);
                bundle        = bundleResult.buffer;
                actionHandler = bundleResult.actionHandler;
                appInstance   = bundleResult.appInstance;

                if (appInstance) appInstance.attachDevServer(server);
                server.pushScreenPatches(bundle, bundleResult.screens, bundleResult.entry);
            } catch (err) {
                console.error(`  ❌ Rebuild error: ${err.message}`);
            }
        }, 200);
    });

    await server.start();

    // ── Device action handler ─────────────────────────────────────────────────
    server.server.on('deviceAction', ({ id, action, value }) => {
        console.log(`\n⚡ [DEVICE ACTION] ${id} -> ${action} (value: ${value})`);
        try {
            let v = value;
            if (v === 'true')  v = true;
            else if (v === 'false') v = false;
            else if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) v = Number(v);

            if (typeof actionHandler === 'function') actionHandler(action, v);
        } catch (e) {
            console.error(`  ❌ Action handling error: ${e.message}`);
        }
    });

    // ── Optional project server.js ────────────────────────────────────────────
    const projectServerPath = path.resolve(cwd, 'server.js');
    if (fs.existsSync(projectServerPath)) {
        console.log('  🚀 Loading project server-side logic (server.js)...');
        try {
            const projectServer = require(projectServerPath);
            if (typeof projectServer === 'function') projectServer(server.server);
        } catch (e) {
            console.error(`  ❌ Error loading server.js: ${e.message}`);
        }
    }

    // Initial push after server is ready
    setTimeout(() => server.pushReload(bundle), 500);
}

module.exports = { cmdDev };
