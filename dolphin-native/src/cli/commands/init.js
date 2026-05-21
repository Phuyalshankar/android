'use strict';

/**
 * 🌊 Dolphin CLI — `init` command
 * Scaffold a new Dolphin mobile project with production-ready folder structure.
 *
 * Usage: dolphin init <AppName>
 */

const path = require('path');
const fs   = require('fs');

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

    // ── Folder structure ────────────────────────────────────────
    const folders = [
        'pages',
        'components',
        'hooks',
        'assets',
        'assets/images',
        'assets/fonts',
        'store',
        'utils',
        'dist',
    ];
    fs.mkdirSync(dir, { recursive: true });
    folders.forEach(f => fs.mkdirSync(path.join(dir, f), { recursive: true }));

    // ── dolphin.config.js ───────────────────────────────────────
    fs.writeFileSync(path.join(dir, 'dolphin.config.js'),
`'use strict';

module.exports = {
    app:      '${appName}',
    version:  '1.0.0',
    platform: 'ANDROID',   // ANDROID | IOS | UNIVERSAL
    package:  'com.${appName.toLowerCase()}.app',
    entry:    'Home',       // First screen to show
    dev: {
        host:     '0.0.0.0',
        port:     7788,
        httpPort: 7787,
    },
};
`);

    // ── app.jsx  (main entry) ───────────────────────────────────
    fs.writeFileSync(path.join(dir, 'app.jsx'),
`'use strict';

const Dolphin = require('dolphinjs');
const config  = require('./dolphin.config.js');

// ── Pages ────────────────────────────────────────────────────
const { HomeScreen } = require('./pages');

// ── Create App ───────────────────────────────────────────────
const app = Dolphin.createApp({ platform: config.platform, debug: true })
    .name(config.app)
    .version(config.version);

// ── Register Screens ─────────────────────────────────────────
app.screen('Home', HomeScreen);

// ── Build & Export ───────────────────────────────────────────
const bundle = app.entry(config.entry).build();
app.printReport();
module.exports = bundle;
`);

    // ── pages/HomeScreen.jsx ────────────────────────────────────
    fs.writeFileSync(path.join(dir, 'pages', 'HomeScreen.jsx'),
`'use strict';

const { compose, AppBar, Card, Text, Button } = require('dolphinjs/components');

/**
 * HomeScreen — the default landing screen.
 */
const HomeScreen = compose(
    AppBar  ({ title: '${appName}', padding: 12 }),
    Card    ({ padding: 16, animation: 'fade' }),
    Text    ({ text: 'Welcome to ${appName}!', padding: 8 }),
    Button  ({ label: 'Get Started', padding: 12, animation: 'slide' }),
);

module.exports = { HomeScreen };
`);

    // ── pages/index.js  (barrel) ────────────────────────────────
    fs.writeFileSync(path.join(dir, 'pages', 'index.js'),
`'use strict';

/**
 * Pages barrel — export all screens from one place.
 * Import example: const { HomeScreen } = require('./pages');
 */

const { HomeScreen } = require('./HomeScreen');

module.exports = { HomeScreen };
`);

    // ── hooks/useAppState.js ────────────────────────────────────
    fs.writeFileSync(path.join(dir, 'hooks', 'useAppState.js'),
`'use strict';

/**
 * useAppState — lightweight reactive state for Dolphin screens.
 *
 * @param {*} initial  Initial value
 * @returns [getValue, setValue]
 */
function useAppState(initial) {
    let _value = initial;
    const listeners = [];

    const getValue = () => _value;

    const setValue = (next) => {
        _value = typeof next === 'function' ? next(_value) : next;
        listeners.forEach(fn => fn(_value));
    };

    const subscribe = (fn) => {
        listeners.push(fn);
        return () => {
            const i = listeners.indexOf(fn);
            if (i !== -1) listeners.splice(i, 1);
        };
    };

    return { getValue, setValue, subscribe };
}

module.exports = { useAppState };
`);

    // ── hooks/index.js  (barrel) ────────────────────────────────
    fs.writeFileSync(path.join(dir, 'hooks', 'index.js'),
`'use strict';

/**
 * Hooks barrel — export all custom hooks.
 * Import example: const { useAppState } = require('./hooks');
 */

const { useAppState } = require('./useAppState');

module.exports = { useAppState };
`);

    // ── components/index.js  (barrel) ───────────────────────────
    fs.writeFileSync(path.join(dir, 'components', 'index.js'),
`'use strict';

/**
 * Components barrel — export all reusable UI components.
 * Import example: const { MyButton } = require('./components');
 */

// Add your custom components here:
// const { MyButton } = require('./MyButton');

module.exports = {};
`);

    // ── utils/index.js ──────────────────────────────────────────
    fs.writeFileSync(path.join(dir, 'utils', 'index.js'),
`'use strict';

/**
 * Utils barrel — shared utility functions.
 */

/**
 * Format a price value to a locale string.
 * @param {number} amount
 * @param {string} currency
 */
function formatPrice(amount, currency = 'USD') {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
}

module.exports = { formatPrice };
`);

    // ── store/index.js ──────────────────────────────────────────
    fs.writeFileSync(path.join(dir, 'store', 'index.js'),
`'use strict';

/**
 * Store barrel — app-level state management.
 * Uses Dolphin's lightweight BinStore under the hood.
 */

// const Dolphin = require('dolphinjs');
// const appStore = Dolphin.createStore({ persist: false });

// module.exports = { appStore };
module.exports = {};
`);

    // ── server.js ───────────────────────────────────────────────
    fs.writeFileSync(path.join(dir, 'server.js'),
`'use strict';

/**
 * server.js — optional server-side logic for Dolphin dev server.
 * This file is auto-loaded by \`dolphin dev\` if present.
 *
 * @param {DolphinServer} server - The running DolphinServer instance
 */
module.exports = function(server) {
    // Handle custom server-side events here
    server.on('deviceAction', ({ id, action, value }) => {
        console.log(\`[server.js] Action from \${id}: \${action} = \${value}\`);
    });
};
`);

    // ── package.json ─────────────────────────────────────────────
    const pkg = {
        name:        appName.toLowerCase().replace(/\s+/g, '-'),
        version:     '1.0.0',
        description: `Dolphin mobile app — ${appName}`,
        main:        'app.jsx',
        scripts: {
            dev:   'dolphin dev',
            build: 'dolphin build',
            'build:android': 'dolphin build --android',
        },
        dependencies: { dolphinjs: '*' },
    };
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2));

    // ── .gitignore ───────────────────────────────────────────────
    fs.writeFileSync(path.join(dir, '.gitignore'),
`node_modules/
dist/
*.dolp
.dolphin-android/
`);

    // ── README.md ────────────────────────────────────────────────
    fs.writeFileSync(path.join(dir, 'README.md'),
`# ${appName}

Built with 🌊 **Dolphin Mobile Platform** — Pure Binary Native • No WebView • No Bridge

## Project Structure

\`\`\`
${appName}/
├── pages/          ← App screens (HomeScreen, etc.)
├── components/     ← Reusable UI components
├── hooks/          ← Custom hooks (useAppState, etc.)
├── store/          ← State management
├── utils/          ← Shared utilities
├── assets/         ← Images, fonts, etc.
├── app.jsx         ← App entry point
├── server.js       ← Optional server-side logic
└── dolphin.config.js
\`\`\`

## Getting Started

\`\`\`bash
npm install
dolphin dev             # hot-patch dev server
dolphin build           # compile to .dolp bundle
dolphin build --android # compile + build APK
\`\`\`
`);

    // ── Print success ─────────────────────────────────────────────
    console.log('');
    console.log(`  🌊 \x1b[1m\x1b[36mDolphin project created:\x1b[0m ${appName}/`);
    console.log('');
    console.log('  \x1b[90mStructure:\x1b[0m');
    console.log(`    ${appName}/pages/          ← screens`);
    console.log(`    ${appName}/components/     ← reusable UI`);
    console.log(`    ${appName}/hooks/          ← custom hooks`);
    console.log(`    ${appName}/store/          ← state`);
    console.log(`    ${appName}/utils/          ← helpers`);
    console.log(`    ${appName}/assets/         ← images & fonts`);
    console.log('');
    console.log('  \x1b[90mNext steps:\x1b[0m');
    console.log(`    cd ${appName}`);
    console.log('    npm install');
    console.log('    dolphin dev');
    console.log('');
}

module.exports = { cmdInit };
