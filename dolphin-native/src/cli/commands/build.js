'use strict';

/**
 * 🌊 Dolphin CLI — `build` command
 * Compile project to .dolp bundle (+ optional Android APK).
 *
 * Usage:
 *   dolphin build
 *   dolphin build --android
 *   dolphin build --android --release
 *   dolphin build --android --run
 */

const path = require('path');
const fs   = require('fs');
const { performance } = require('perf_hooks');
const { buildBundle } = require('../helpers/buildBundle');

async function cmdBuild(args) {
    const cwd = process.cwd();

    // ── Resolve config & entry path ──────────────────────────────
    const possibleConfigs = [
        path.resolve(cwd, 'dolphin.config.js'),
        path.resolve(cwd, 'dolphin-native', 'dolphin.config.js'),
        path.resolve(__dirname, '../../../dolphin.config.js')
    ];
    const configPath = possibleConfigs.find(p => fs.existsSync(p));

    if (!configPath) {
        console.error('❌  dolphin.config.js not found.');
        process.exit(1);
    }
    const config = require(configPath);

    const projectRoot = path.dirname(configPath);
    const entryPaths = [
        path.resolve(projectRoot, 'app.jsx'),
        path.resolve(projectRoot, 'app.js'),
        path.resolve(projectRoot, 'DemoApp', 'app.jsx'),
        path.resolve(projectRoot, 'DemoApp', 'app.js')
    ];
    const appPath = entryPaths.find(p => fs.existsSync(p));
    if (!appPath) {
        console.error('❌  Entry file (app.js or app.jsx) not found.');
        process.exit(1);
    }

    console.log('');
    console.log('   \x1b[1m\x1b[36m🌊 DOLPHIN BUILD\x1b[0m');
    console.log('   \x1b[90m─────────────────────────────────────────\x1b[0m');

    const startTime = performance.now();

    // ── Bust require cache for fresh build ──────────────────────
    const appDir = path.dirname(path.resolve(appPath));
    Object.keys(require.cache).forEach(key => {
        const n = key.replace(/\\/g, '/').toLowerCase();
        if (n.startsWith(appDir.replace(/\\/g, '/').toLowerCase()) ||
            n.includes('/src/framework')) {
            delete require.cache[key];
        }
    });

    // ── Compile bundle ──────────────────────────────────────────
    const bundleResult = buildBundle(appPath, config);
    const bundle       = bundleResult.buffer;

    // ── Write to dist/ ──────────────────────────────────────────
    const distDir = path.resolve(cwd, 'dist');
    fs.mkdirSync(distDir, { recursive: true });

    const outFile = path.join(distDir, `${config.app || 'app'}.dolp`);
    fs.writeFileSync(outFile, bundle);

    const time = (performance.now() - startTime).toFixed(1);
    console.log(`   ✨ \x1b[32mBuild complete!\x1b[0m (${time}ms)`);
    console.log(`   📦 \x1b[1mOutput:\x1b[0m \x1b[90m${outFile}\x1b[0m`);
    console.log(`   📊 \x1b[1mSize:\x1b[0m   \x1b[33m${bundle.length} bytes\x1b[0m`);
    console.log('');

    // ── Optional: Android APK build ─────────────────────────────
    if (args.includes('--android')) {
        const { AndroidBuilder } = require('../../android/AndroidBuilder');
        const builder = new AndroidBuilder({
            appName:    config.app     || 'DolphinApp',
            package:    config.package || 'io.dolphin.app',
            version:    config.version || '1.0.0',
            entry:      config.entry   || 'Home',
            dolpBundle: outFile,
            release:    args.includes('--release'),
            verbose:    args.includes('--verbose'),
            projectDir: path.resolve(cwd, '.dolphin-android'),
            devPort:    config.dev?.port || 7788,
            devHost:    config.dev?.host || null,
            run:        args.includes('--run'),
        });
        await builder.build();
    } else {
        console.log('  Next steps:');
        console.log('    dolphin android build     ← build full APK (no Android Studio)');
        console.log('    dolphin build --android   ← compile + build APK in one step');
        console.log('');
    }

    return { outFile, bundle };
}

module.exports = { cmdBuild };
