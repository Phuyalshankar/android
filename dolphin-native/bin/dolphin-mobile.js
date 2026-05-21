#!/usr/bin/env node
'use strict';

/**
 * 🌊 Dolphin Mobile CLI
 *
 * Commands:
 *   dolphin init <AppName>       - Scaffold a new Dolphin mobile project
 *   dolphin dev                  - Start hot-binary-patch dev server
 *   dolphin build                - Compile project to .dolp bundle
 *   dolphin build --android      - Build .dolp + full Android APK (no Studio!)
 *   dolphin android setup        - Auto-install Android SDK command-line tools
 *   dolphin android build        - Build APK from existing project
 *   dolphin inspect <file>       - Decode and pretty-print a .dolp binary
 */

const path    = require('path');
const fs      = require('fs');
const { performance } = require('perf_hooks');

const { DolphinBinaryProtocol } = require('../src/protocol/DolphinBinaryProtocol');
const { DolphinFramework, DolphinApp } = require('../src/framework/DolphinFramework');
const { DevServer } = require('../src/runtime/DevServer');

// Enable JSX compilation via Babel if present
try {
    require('@babel/register')({
        presets: [],
        plugins: ['@babel/plugin-transform-react-jsx'],
        extensions: ['.js', '.jsx']
    });
    // Mock React.createElement so Babel output doesn't crash
    global.React = {
        createElement: function(type, props, ...children) {
            return {
                $$typeof: Symbol.for('react.element'),
                type,
                props: { ...props, children }
            };
        }
    };
} catch (e) {}

const VERSION = require('../../package.json').version;

// ─────────────────────────────────────────────────────────────
// MAIN DISPATCH
// ─────────────────────────────────────────────────────────────

const [,, command, sub, ...rest] = process.argv;
const allArgs = [sub, ...rest].filter(Boolean);

switch (command) {
    case 'init':    cmdInit(sub); break;
    case 'dev':     cmdDev(allArgs); break;
    case 'build':   cmdBuild(allArgs); break;
    case 'inspect': cmdInspect(sub); break;
    case 'android': cmdAndroid(sub, rest); break;
    default:        showHelp(); break;
}

// ─────────────────────────────────────────────────────────────
// INIT  —  scaffold a new project
// ─────────────────────────────────────────────────────────────

function cmdInit(appName) {
    if (!appName) {
        console.error('❌  Usage: dolphin init <AppName>');
        process.exit(1);
    }

    const dir = path.resolve(process.cwd(), appName);
    if (fs.existsSync(dir)) {
        console.error(`❌  Directory "${appName}" already exists.`);
        process.exit(1);
    }

    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(path.join(dir, 'screens'));
    fs.mkdirSync(path.join(dir, 'components'));
    fs.mkdirSync(path.join(dir, 'assets'));

    // dolphin.config.js
    fs.writeFileSync(path.join(dir, 'dolphin.config.js'), `
'use strict';

module.exports = {
    app:      '${appName}',
    version:  '1.0.0',
    platform: 'ANDROID',   // ANDROID | IOS | UNIVERSAL
    entry:    'Home',       // First screen to show
    dev: {
        port    : 9091,
        httpPort: 9090,
    }
};
`.trimStart());

    // app.js  (main app definition)
    fs.writeFileSync(path.join(dir, 'app.js'), `
'use strict';

const Dolphin  = require('dolphinjs');
const { Button, Text, Column, AppBar, Card, compose } = require('dolphinjs/components');
const config   = require('./dolphin.config.js');

// ─── Create App ────────────────────────────────────────────
const app = Dolphin.createApp({ platform: config.platform, debug: true })
    .name(config.app)
    .version(config.version);

// ─── Home Screen ───────────────────────────────────────────
// Compose Titan 16-byte components into a screen
app.screen('Home', compose(
    AppBar  ({ padding: 12 }),
    Card    ({ padding: 16, animation: 'fade' }),
    Text    ({ padding: 8 }),
    Button  ({ padding: 12, animation: 'slide' }),
));

// ─── Build & Export ────────────────────────────────────────
const bundle = app.entry(config.entry).build();
app.printReport();
module.exports = bundle;
`.trimStart());

    // package.json for the new app
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({
        name:         appName.toLowerCase().replace(/\s+/g, '-'),
        version:     '1.0.0',
        description: `Dolphin mobile app — ${appName}`,
        main:        'app.js',
        scripts: {
            dev:   'dolphin dev',
            build: 'dolphin build',
        },
        dependencies: { dolphinjs: `^${VERSION}` }
    }, null, 2));

    // .gitignore
    fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\ndist/\n*.dolphin-bundle\n');

    // README
    fs.writeFileSync(path.join(dir, 'README.md'), `# ${appName}

Built with 🌊 [Dolphin Mobile Platform](https://npmjs.com/package/dolphinjs)

## Getting Started

\`\`\`bash
npm install
dolphin dev      # start hot-patch dev server
dolphin build    # compile to .dolphin-bundle
dolphin inspect dist/${appName}.dolp   # inspect binary
\`\`\`
`);

    console.log('');
    console.log(`  🌊 Dolphin project created: ${appName}/`);
    console.log('');
    console.log('  Files:');
    console.log(`    ${appName}/app.js            ← define screens & components`);
    console.log(`    ${appName}/dolphin.config.js ← platform & dev server config`);
    console.log('');
    console.log('  Next steps:');
    console.log(`    cd ${appName}`);
    console.log('    npm install');
    console.log('    dolphin dev');
    console.log('');
}

// ─────────────────────────────────────────────────────────────
// DEV  —  hot binary patch dev server
// ─────────────────────────────────────────────────────────────

function setupAdbReverse(port) {
    try {
        const { execSync } = require('child_process');
        // Automatically setup port forwarding for USB debugging
        execSync(`adb reverse tcp:${port} tcp:${port}`, { stdio: 'ignore' });
        console.log(`   🔌 adb reverse tcp:${port} established (USB)`);
    } catch (e) {
        // Silently ignore if adb is missing or device not connected via USB
    }
}

async function cmdDev(args) {
    const possibleConfigs = [
        path.resolve(process.cwd(), 'dolphin.config.js'),
        path.resolve(process.cwd(), 'dolphin-native', 'dolphin.config.js'),
        path.resolve(__dirname, '../dolphin.config.js')
    ];
    const configPath = possibleConfigs.find(p => fs.existsSync(p));

    if (!configPath) {
        console.error('❌  dolphin.config.js not found. Are you in a Dolphin project?');
        process.exit(1);
    }

    const config = require(configPath);
    const projectRoot = path.dirname(configPath);

    const possiblePaths = [
        path.resolve(projectRoot, 'app.jsx'),
        path.resolve(projectRoot, 'app.js'),
        path.resolve(projectRoot, 'DemoApp', 'app.jsx'),
        path.resolve(projectRoot, 'DemoApp', 'app.js')
    ];
    
    let appPath = possiblePaths.find(p => fs.existsSync(p));

    if (!fs.existsSync(appPath)) {
        console.error('❌  app.js or app.jsx not found. Please create an entry file.');
        process.exit(1);
    }

    let bundleResult = buildBundle(appPath, config);
    let bundle = bundleResult.buffer;
    let actionHandler = bundleResult.actionHandler;
    let appInstance = bundleResult.appInstance;

    const port = config.dev.port || 9091;
    setupAdbReverse(port);

    const server = new DevServer({
        host:     config.dev.host || '0.0.0.0',
        port:     port,
        httpPort: config.dev.httpPort || 9090,
        watchDir: process.cwd()
    });

    // Log when a physical device actually connects to the server
    server.server.on('connection', ({ id, ip }) => {
        console.log(`   📱 \x1b[32mDevice Linked:\x1b[0m ${id} @ ${ip}`);
    });

    if (appInstance) appInstance.attachDevServer(server);

    server.on('ready', () => {
        console.log('📦 Sending initial bundle to connected devices...');
        server.pushReload(bundle);
    });

    let rebuildTimer = null;
    server.on('fileChanged', ({ file }) => {
        // Debounce: wait 200ms so rapid saves don't double-rebuild
        clearTimeout(rebuildTimer);
        rebuildTimer = setTimeout(() => {
            console.log(`  🔄 Rebuilding: ${file}`);
            try {
                // Clear all project files from require cache (case-insensitive for Windows)
                const cwdLower = process.cwd().replace(/\\/g, '/').toLowerCase();
                const srcPath = path.resolve(__dirname, '../src').replace(/\\/g, '/').toLowerCase();
                
                Object.keys(require.cache).forEach(k => {
                    const normK = k.replace(/\\/g, '/').toLowerCase();
                    if (normK.startsWith(cwdLower) || normK.includes('/src/')) {
                        delete require.cache[k];
                    }
                });
                bundleResult = buildBundle(appPath, config);
                bundle = bundleResult.buffer;
                actionHandler = bundleResult.actionHandler;
                appInstance = bundleResult.appInstance;
                if (appInstance) {
                    appInstance.attachDevServer(server);
                    server.pushScreenPatches(bundle, bundleResult.screens, bundleResult.entry);
                } else {
                    server.pushScreenPatches(bundle, bundleResult.screens, bundleResult.entry);
                }
            } catch (err) {
                console.error(`  ❌ Rebuild error: ${err.message}`);
            }
        }, 200);
    });

    await server.start();
    
    // Handle device → server actions (e.g. button presses) by invoking the app's onAction handler.
    server.server.on('deviceAction', ({ id, action, value }) => {
        console.log(`\n⚡ [DEVICE ACTION] ${id} -> ${action} (value: ${value})`);
        try {
            let v = value;
            if (v === 'true') v = true;
            else if (v === 'false') v = false;
            else if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) v = Number(v);
            
            if (typeof actionHandler === 'function') {
                actionHandler(action, v);
            }
        } catch (e) {
            console.error(`  ❌ Action handling error: ${e.message}`);
        }
    });
    
    // Check for project-level server-side logic
    const projectServerPath = path.resolve(process.cwd(), 'server.js');
    if (fs.existsSync(projectServerPath)) {
        console.log('  🚀 Loading project server-side logic (server.js)...');
        try {
            const projectServer = require(projectServerPath);
            if (typeof projectServer === 'function') {
                projectServer(server.server); // Pass the DolphinServer instance
            }
        } catch (e) {
            console.error(`  ❌ Error loading server.js: ${e.message}`);
        }
    }

    // Initial push after server is ready
    setTimeout(() => {
        server.pushReload(bundle);
    }, 500);
}

// ─────────────────────────────────────────────────────────────
// BUILD  —  compile project to .dolphin-bundle (+optional APK)
// ─────────────────────────────────────────────────────────────

async function cmdBuild(args) {
    const possibleConfigs = [
        path.resolve(process.cwd(), 'dolphin.config.js'),
        path.resolve(process.cwd(), 'dolphin-native', 'dolphin.config.js'),
        path.resolve(__dirname, '../dolphin.config.js')
    ];
    const configPath = possibleConfigs.find(p => fs.existsSync(p));

    if (!configPath) {
        console.error('❌  dolphin.config.js not found.');
        process.exit(1);
    }

    const config  = require(configPath);
    const projectRoot = path.dirname(configPath);
    
    // Look for entry file in CWD or DemoApp folder
    const possiblePaths = [
        path.resolve(projectRoot, 'app.jsx'),
        path.resolve(projectRoot, 'app.js'),
        path.resolve(projectRoot, 'DemoApp', 'app.jsx'),
        path.resolve(projectRoot, 'DemoApp', 'app.js')
    ];
    
    let appPath = possiblePaths.find(p => fs.existsSync(p));

    if (!appPath) {
        console.error(`❌  Entry file (app.js or app.jsx) not found.`);
        process.exit(1);
    }

    console.log('');
    console.log('   \x1b[1m\x1b[36m🌊 DOLPHIN BUILD\x1b[0m');
    console.log('   \x1b[90m─────────────────────────────────────────\x1b[0m');
    const startTime = performance.now();

    // Ensure fresh build by clearing require cache for the whole app directory
    const fullPath = path.resolve(appPath);
    const appDir = path.dirname(fullPath);
    Object.keys(require.cache).forEach(key => {
        if (key.startsWith(appDir) || key.includes(path.join('src', 'framework'))) {
            delete require.cache[key];
        }
    });

    const bundleResult = buildBundle(appPath, config);
    const bundle = bundleResult.buffer;

    const distDir = path.resolve(projectRoot, 'dist');
    fs.mkdirSync(distDir, { recursive: true });

    const outFile = path.join(distDir, `${config.app || 'app'}.dolp`);
    fs.writeFileSync(outFile, bundle);

    const time = (performance.now() - startTime).toFixed(1);
    console.log(`   ✨ \x1b[32mBuild complete!\x1b[0m (${time}ms)`);
    console.log(`   📦 \x1b[1mOutput:\x1b[0m \x1b[90m${outFile}\x1b[0m`);
    console.log(`   📊 \x1b[1mSize:\x1b[0m   \x1b[33m${bundle.length} bytes\x1b[0m`);
    console.log('');

    // --android: also build full Android APK (no Studio needed)
    if (args.includes('--android')) {
        const { AndroidBuilder } = require('../src/android/AndroidBuilder');
        const builder = new AndroidBuilder({
            appName:    config.app     || 'DolphinApp',
            package:    config.package || 'io.dolphin.app',
            version:    config.version || '1.0.0',
            entry:      config.entry   || 'Home',
            dolpBundle: outFile,
            release:    args.includes('--release'),
            verbose:    args.includes('--verbose'),
            projectDir: path.resolve(projectRoot, '.dolphin-android'),
            devPort:    config.dev?.port || 7788,
            devHost:    config.dev?.host || null,
            run:        args.includes('--run'),
        });
        await builder.build();
    } else {
        console.log('  Next steps:');
        console.log(`    dolphin android build     ← build full APK (no Android Studio)`);
        console.log(`    dolphin build --android   ← compile + build APK in one step`);
        console.log('');
    }
}

// ─────────────────────────────────────────────────────────────
// INSPECT  —  decode a .dolp binary
// ─────────────────────────────────────────────────────────────

function cmdInspect(filePath) {
    if (!filePath) {
        console.error('❌  Usage: dolphin inspect <file.dolp>');
        process.exit(1);
    }

    const resolved = path.resolve(process.cwd(), filePath);
    if (!fs.existsSync(resolved)) {
        console.error(`❌  File not found: ${resolved}`);
        process.exit(1);
    }

    const buf      = fs.readFileSync(resolved);
    const protocol = new DolphinBinaryProtocol();

    try {
        const parsed = protocol.deserialize(buf);

        console.log('');
        console.log('  🌊 DOLPHIN BUNDLE INSPECTOR');
        console.log('  ═════════════════════════════════════════');
        console.log(`  File:       ${path.basename(resolved)}`);
        console.log(`  Size:       ${buf.length} bytes`);
        console.log(`  Magic:      ${parsed.magic}`);
        console.log(`  Version:    ${parsed.version}`);
        console.log(`  Checksum:   ${parsed.checksumValid ? '✅ valid' : '❌ INVALID'}`);
        console.log(`  Screens:    ${parsed.scrCount}`);
        parsed.screens.forEach((s, i) => {
            console.log(`    [${i}] "${s.name}"  compOff=${s.compOff}  compCnt=${s.compCnt}  data=${s.dataLen}B`);
        });
        console.log(`  Components: ${parsed.compCount}`);
        parsed.components.forEach((c, i) => {
            console.log(protocol.inspectComponent(c, i));
        });
        console.log('  ═════════════════════════════════════════');
        console.log('');
    } catch (err) {
        console.error(`❌  Parse error: ${err.message}`);
        process.exit(1);
    }
}

// ─────────────────────────────────────────────────────────────
// INTERNAL: BUILD BUNDLE
// ─────────────────────────────────────────────────────────────

function buildBundle(appPath, config) {
    const app = require(appPath);
    // If app.js exports a DolphinApp instance, use it. 
    // If it exports the result of app.build(), we have to handle it.
    const isInstance = app.constructor.name === 'DolphinApp';
    const appBundle = isInstance ? app.build() : app;
    
    const protocol = new DolphinBinaryProtocol();
    
    console.log('   🔍 App screens:', Object.keys(appBundle.screens || {}));
    
    const screens = [];
    const components = [];
    let compOffset = 0;

    for (const [name, screen] of Object.entries(appBundle.screens || {})) {
        console.log(`   🔍 Screen "${name}":`, {
            binaryType: screen.binaryType,
            binaryIsBuffer: Buffer.isBuffer(screen.binary),
            binaryIsArray: Array.isArray(screen.binary),
            binaryLength: screen.binary ? (Buffer.isBuffer(screen.binary) ? screen.binary.length : screen.binary.length) : 0,
            rawDataLength: screen.rawData ? screen.rawData.length : 0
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
            data: screen.rawData || Buffer.alloc(0),
            componentOffset: compOffset,
            components: screenComps
        });
        compOffset += screenComps.length;
        
        console.log(`   📱 "${name}": ${screenComps.length} components`);
    }

    console.log(`   📦 Total: ${screens.length} screens, ${components.length} components`);
    return {
          buffer: protocol.serialize({
              screens,
              components,
              entry: appBundle.entry,
              drawer: appBundle.drawer,
              flags: appBundle.flags || 0
          }),
          screens,
          entry: appBundle.entry,
          actionHandler: appBundle.__actionHandler,
          appInstance: isInstance ? app : null
      };
}

// ─────────────────────────────────────────────────────────────
// ANDROID  —  android setup / build subcommands
// ─────────────────────────────────────────────────────────────

async function cmdAndroid(subCmd, args) {
    const { AndroidBuilder } = require('../src/android/AndroidBuilder');
    const { SDKSetup }       = require('../src/android/SDKSetup');

    if (subCmd === 'setup') {
        const setup = new SDKSetup({ verbose: (args||[]).includes('--verbose') });
        await setup.run();
        return;
    }

    // default: build
    const configPath = path.resolve(process.cwd(), 'dolphin.config.js');
    if (!fs.existsSync(configPath)) {
        console.error('❌  dolphin.config.js not found. Run: dolphin init <AppName>');
        process.exit(1);
    }
    const config  = require(configPath);
    const distDir = path.resolve(process.cwd(), 'dist');
    const dolpFile = path.join(distDir, `${config.app || 'app'}.dolp`);
    await cmdBuild([]); 
    const builder = new AndroidBuilder({
        appName:    config.app     || 'DolphinApp',
        package:    config.package || 'io.dolphin.app',
        version:    config.version || '1.0.0',
        entry:      config.entry   || 'Home',
        dolpBundle: dolpFile,
        release:    (args||[]).includes('--release'),
        verbose:    (args||[]).includes('--verbose'),
        devPort:    config.dev?.port || 9091,
        devHost:    config.dev?.host || null,
        run:        (args||[]).includes('--run'),
    });
    await builder.build();
}

// ─────────────────────────────────────────────────────────────
// HELP
// ─────────────────────────────────────────────────────────────

function showHelp() {
    console.log(`
   🌊 \x1b[1m\x1b[36mDOLPHIN MOBILE PLATFORM\x1b[0m v${VERSION}
   \x1b[90mPure Binary Native • No WebView • No Bridge • Zero Studio\x1b[0m

   \x1b[1mCOMMANDS:\x1b[0m
     \x1b[32minit\x1b[0m <AppName>           Scaffold a new project
     \x1b[32mdev\x1b[0m                    Start hot-binary-patch server
     \x1b[32mbuild\x1b[0m                  Compile project to .dolp bundle
     \x1b[32mandroid setup\x1b[0m          Auto-install Android toolchain
     \x1b[32mandroid build\x1b[0m          Build signed APK for production
     \x1b[32minspect\x1b[0m <file>         Deep-dive into binary bundle

   \x1b[1mWORKFLOW:\x1b[0m
     \x1b[90m1.\x1b[0m dolphin android setup
     \x1b[90m2.\x1b[0m dolphin init MyApp
     \x1b[90m3.\x1b[0m dolphin android build \x1b[33m--release\x1b[0m
     \x1b[90m4.\x1b[0m dolphin dev
`);
}
