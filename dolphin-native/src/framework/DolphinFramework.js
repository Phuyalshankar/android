'use strict';

const path = require('path');
const { performance } = require('perf_hooks');
const DolphinCompiler = require('../compiler/DolphinCompiler');
const UniversalUIImporter = require('../ui/UniversalUIImporter');
const DolphinTitanBridge = require('../integration/DolphinTitanBridge');
const HybridParser = require('../parser/HybridParser');
const { VERSION } = require('../constants/defaults');

/**
 * 🌊 DolphinFramework - World's Fastest Mobile App Development Platform
 * The top-level API for building cross-platform mobile apps with Dolphin.
 */
class DolphinFramework {
    constructor(config = {}) {
        this.config = {
            platform: config.platform || 'NATIVE',
            debug: config.debug || false,
            hotReload: config.hotReload !== false,
            stateManager: config.stateManager !== false,
            ...config
        };

        // Core engines
        this.compiler = new DolphinCompiler({ ...this.config, titanMode: true });
        this.importer = new UniversalUIImporter();
        this.hybridParser = new HybridParser({ ...this.config, enableJSX: true });
        
        // Load CDNs from config if available
        if (this.config.ui && this.config.ui.cdns) {
            this.importer.setCDNs(this.config.ui.cdns);
        }
        
        this.bridge = new DolphinTitanBridge(this.config);

        // Link engines
        this.bridge.attachDolphinCompiler(this.compiler);
        this.bridge.attachUniversalImporter(this.importer);

        // App state
        this._screens = new Map();
        this._components = new Map();
        this._globalState = {};
        this._stateListeners = new Map();
        this._devServer = null;

        this._log('🌊 DolphinFramework v' + VERSION + ' initialized');
        this._log(`   Platform: ${this.config.platform}`);
        this._log(`   Hot Reload: ${this.config.hotReload ? 'ON' : 'OFF'}`);
    }

    /**
     * Attach a DevServer for hot patching
     */
    attachDevServer(server) {
        this._devServer = server;
        if (this.bridge) {
            this.bridge._devServer = server;
        }
        this._log('📡 DevServer attached to framework');
        return this;
    }

    // ─────────────────────────────────────────────
    // APP CREATION
    // ─────────────────────────────────────────────

    /**
     * Create a new Dolphin mobile app
     * @param {object} config - App config
     * @returns {DolphinApp}
     */
    static createApp(config = {}) {
        const framework = new DolphinFramework(config);
        return new DolphinApp(framework);
    }

    // ─────────────────────────────────────────────
    // SCREEN MANAGEMENT
    // ─────────────────────────────────────────────

    /**
     * Register a screen
     * @param {string} name - Screen name
     * @param {string|object|function} ui - HTML, JSX, or UI Schema
     * @param {object} options - Compile options
     */
    registerScreen(name, ui, options = {}) {
        const startTime = performance.now();
        
        // Use HybridParser for auto-detection and conversion
        const parseResult = this.hybridParser.parse(ui, {
            platform: this.config.platform,
            ...options
        });

        if (!parseResult.success) {
            throw new Error(`Failed to parse screen "${name}": ${parseResult.error}`);
        }

        // Determine what to compile:
        //  - HTML/JSX string path  → parseResult.html or convertedHTML (string)
        //  - Schema/COMPONENT path → parseResult.content (object schema)
        //  Both are handled by bridge.compile() which auto-detects type.
        const contentToCompile = parseResult.html
            || parseResult.convertedHTML
            || parseResult.content;

        if (!contentToCompile) {
            throw new Error(`No compilable content from screen "${name}"`);
        }

        // Convert parsed content to binary
        const result = this.bridge.compile(contentToCompile, {
            platform: this.config.platform,
            ...options
        });

        if (!result.success) {
            throw new Error(`Failed to compile screen "${name}": ${result.error}`);
        }

        this._screens.set(name, {
            name,
            binary: result.buffer,
            rawData: result.stringData || Buffer.alloc(0),
            binaryType: result.binaryType || 'DOLPHIN',
            contentType: parseResult.contentType,
            size: result.buffer.length,
            compiledAt: Date.now(),
            compileTime: performance.now() - startTime,
            parseTime: parseResult.parseTime
        });

        this._log(`📱 Screen "${name}" registered (${parseResult.contentType}, ${result.buffer.length} bytes, ${(performance.now() - startTime).toFixed(2)}ms)`);
        return this;
    }

    /**
     * Get a compiled screen binary
     * @param {string} name - Screen name
     */
    getScreen(name) {
        const screen = this._screens.get(name);
        if (!screen) throw new Error(`Screen "${name}" not found`);
        return screen;
    }

    // ─────────────────────────────────────────────
    // COMPONENT MANAGEMENT
    // ─────────────────────────────────────────────

    /**
     * Register a reusable component
     * @param {string} name - Component name
     * @param {object} schema - Component UI schema
     */
    registerComponent(name, schema) {
        const binary = this.importer.importSchema(schema, {
            platform: this.config.platform,
            fallbackOnError: true
        });

        this._components.set(name, {
            name,
            schema,
            binary,
            registeredAt: Date.now()
        });

        this._log(`🧩 Component "${name}" registered (16 bytes Titan binary)`);
        return this;
    }

    /**
     * Get a component's Titan binary
     * @param {string} name - Component name
     */
    getComponent(name) {
        const comp = this._components.get(name);
        if (!comp) throw new Error(`Component "${name}" not found`);
        return comp;
    }

    // ─────────────────────────────────────────────
    // STATE MANAGEMENT
    // ─────────────────────────────────────────────

    /**
     * Set global app state
     * @param {string} key
     * @param {*} value
     */
    setState(key, value) {
        const oldValue = this._globalState[key];
        this._globalState[key] = value;

        // Sync with connected devices if dev server is running
        if (this._devServer && this._devServer.server) {
            const devices = this._devServer.server.getConnectedDevices();
            devices.forEach(dev => {
                this._devServer.server.patchState(dev.id, key, value);
            });
        }

        // Notify listeners
        const listeners = this._stateListeners.get(key) || [];
        listeners.forEach(fn => {
            try { fn(value, oldValue); } catch (e) {}
        });
    }

    /**
     * Get global app state
     * @param {string} key
     */
    getState(key) {
        if (!key) return this._globalState;
        return this._globalState[key];
    }

    /**
     * Subscribe to state changes
     * @param {string} key
     * @param {function} listener
     */
    onState(key, listener) {
        if (!this._stateListeners.has(key)) {
            this._stateListeners.set(key, []);
        }
        this._stateListeners.get(key).push(listener);
        return () => {
            const listeners = this._stateListeners.get(key) || [];
            const idx = listeners.indexOf(listener);
            if (idx > -1) listeners.splice(idx, 1);
        };
    }

    // ─────────────────────────────────────────────
    // STATS & DIAGNOSTICS
    // ─────────────────────────────────────────────

    /**
     * Get platform performance report
     */
    getReport() {
        const compilerMetrics = this.compiler.getMetrics();
        const screens = [...this._screens.values()];
        const components = [...this._components.values()];
        const totalBinarySize = screens.reduce((sum, s) => sum + s.size, 0)
            + (components.length * 16);

        return {
            version: VERSION,
            platform: this.config.platform,
            screens: {
                count: screens.length,
                list: screens.map(s => ({ name: s.name, size: s.size, compileTime: s.compileTime.toFixed(2) + 'ms' }))
            },
            components: {
                count: components.length,
                list: components.map(c => c.name)
            },
            totalBinarySize: `${totalBinarySize} bytes`,
            reactNativeEquivalent: `~${Math.round(totalBinarySize / 1024 / 0.3)} KB (estimated)`,
            speedup: '∞ (pre-compiled binary)',
            compiler: compilerMetrics,
            memory: `${(process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2)} MB`
        };
    }

    _log(msg) {
        if (this.config.debug || process.env.DOLPHIN_DEBUG) {
            console.log(msg);
        }
    }
}

// ─────────────────────────────────────────────
// DolphinApp - Chainable app builder
// ─────────────────────────────────────────────

class DolphinApp {
    constructor(framework) {
        this.framework = framework;
        this._name = 'DolphinApp';
        this._version = '1.0.0';
        this._entryScreen = null;
        this._actionHandlers = new Map();
        this._actionHandlerSetup = false;
    }

    // ─────────────────────────────────────────────
    // APP LIFECYCLE
    // ─────────────────────────────────────────────

    /**
     * Clear all registered screens and components
     */
    clear() {
        this.framework._screens.clear();
        this.framework._components.clear();
        this.framework._log('🧹 App cleared (screens and components)');
        return this;
    }

    /**
     * Set app name
     */
    name(name) {
        this._name = name;
        return this;
    }

    /**
     * Set app version
     */
    version(version) {
        this._version = version;
        return this;
    }

    /**
     * Get app state
     */
    getState(key) {
        return this.framework.getState(key);
    }

    /**
     * Add a screen to the app
     */
    screen(name, ui, options = {}) {
        this.framework.registerScreen(name, ui, options);
        return this;
    }

    /**
     * Add a component to the app
     */
    component(name, schema) {
        this.framework.registerComponent(name, schema);
        return this;
    }

    /**
     * Set app state
     */
    state(key, value) {
        this.framework.setState(key, value);
        return this;
    }

    /**
     * Get app state
     */
    getState(key) {
        return this.framework.getState(key);
    }

    /**
     * Listen to state changes
     */
    onState(key, fn) {
        return this.framework.onState(key, fn);
    }

    /**
     * Display a system alert or toast
     * @param {string} title
     * @param {string} message
     */
    alert(title, message) {
        this.framework.setState('app_alert', `${title}|${message}`);
        return this;
    }

    /**
     * Attach a dev server for real-time patching
     */
    attachDevServer(server) {
        this.framework.attachDevServer(server);
        return this;
    }

    /**
     * Set a custom action handler for the entire app
     * @param {function} handler - Function receiving ({deviceId}, action)
     */
    onAction(handler) {
        this._actionHandler = handler;
        if (this.framework.bridge) {
            this.framework.bridge.setActionHandler(handler);
        }
        return this;
    }

    /**
     * Register a modular handler for a specific action or wildcard pattern
     * @param {string} actionName - E.g. 'app:fetch_products' or 'nav:*'
     * @param {function} handler - Async function (action, value, deviceId)
     */
    action(actionName, handler) {
        this._actionHandlers.set(actionName, handler);
        
        if (!this._actionHandlerSetup) {
            this._actionHandlerSetup = true;
            this.onAction(async (action, value, deviceId) => {
                // Exact match
                if (this._actionHandlers.has(action)) {
                    return await this._actionHandlers.get(action)(action, value, deviceId);
                }
                
                // Parameter/Colon-separated match (e.g. action 'app:add_to_cart:1' matches key 'app:add_to_cart')
                for (const [key, fn] of this._actionHandlers.entries()) {
                    if (action.startsWith(key + ':')) {
                        return await fn(action, value, deviceId);
                    }
                }
                
                // Prefix wildcard matching (e.g. 'nav:*')
                for (const [key, fn] of this._actionHandlers.entries()) {
                    if (key.includes('*')) {
                        const prefix = key.split('*')[0];
                        if (action.startsWith(prefix)) {
                            return await fn(action, value, deviceId);
                        }
                    }
                }
                
                console.log(`❓ Unhandled dynamic action: ${action}`);
            });
        }
        return this;
    }

    /**
     * Patch a screen in real-time (Hot Reload / State Sync)
     * @param {string} name - Screen name
     */
    patchScreen(name) {
        const screen = this.framework.getScreen(name);
        // Only call once. DevServer is preferred for broadcasting.
        if (this.framework._devServer) {
            this.framework._devServer.patchScreen(name, screen);
        } else if (this.framework.bridge) {
            this.framework.bridge.patchScreen(name, screen);
        }
        return this;
    }

    /**
     * Compile HTML to Titan Binary directly (BinCSS integration)
     * @param {string} html 
     */
    compileHtml(html) {
        const result = this.framework.bridge.compile(html, {
            platform: this.framework.config.platform,
            outputFormat: 'TITAN'
        });
        if (!result.success) throw new Error(`HTML Compilation Error: ${result.error}`);
        return result.buffer;
    }

    /**
     * Set the entry screen (first screen shown)
     */
    entry(screenName) {
        this._entryScreen = screenName;
        return this;
    }

    /**
     * Set the global drawer screen
     */
    drawer(screenName) {
        this._drawerScreen = screenName;
        return this;
    }

    /**
     * Build the app and return binary bundle
     */
    build() {
        const report = this.framework.getReport();
        const screens = this.framework._screens;
        const components = this.framework._components;

        if (!this._entryScreen && screens.size > 0) {
            this._entryScreen = [...screens.keys()][0];
        }

        return {
            app: this._name,
            version: this._version,
            entry: this._entryScreen,
            drawer: this._drawerScreen,
            __actionHandler: this._actionHandler,
            screens: Object.fromEntries(
                [...screens.entries()].map(([k, v]) => [k, {
                    size: v.size,
                    binaryType: v.binaryType,
                    binary: v.binary,
                    rawData: v.rawData // New: export string pool
                }])
            ),
            components: Object.fromEntries(
                [...components.entries()].map(([k, v]) => [k, {
                    binary: v.binary
                }])
            ),
            report
        };
    }

    /**
     * Navigate to a different screen
     * @param {string} screenName - Target screen name
     */
    navigate(screenName) {
        if (!this.framework._screens.has(screenName)) {
            console.error(`❌ Screen "${screenName}" not found`);
            return false;
        }
        
        this._currentScreen = screenName;
        this.framework._log(`🔄 Navigating to screen: ${screenName}`);
        
        // Notify connected devices (if dev server is running)
        if (this.framework._devServer && this.framework._devServer.server) {
            const screen = this.framework.getScreen(screenName);
            const devices = this.framework._devServer.server.getConnectedDevices();
            devices.forEach(dev => {
                // First, send the screen content
                this.framework._devServer.server.patchScreen(dev.id, screen.name, screen);
                // Then, tell the app to switch to it
                this.framework._devServer.server.navigateToScreen(dev.id, screenName);
            });
        }
        
        return true;
    }

    /**
     * Get current screen name
     */
    getCurrentScreen() {
        return this._currentScreen || this._entryScreen;
    }

    /**
     * Open the side drawer on connected devices
     */
    openDrawer(drawerName = 'MainDrawer') {
        if (this.framework._devServer && this.framework._devServer.server) {
            const devices = this.framework._devServer.server.getConnectedDevices();
            devices.forEach(dev => {
                this.framework._devServer.server.openDrawer(dev.id, drawerName);
            });
        }
    }

    /**
     * Print a performance summary
     */
    printReport() {
        const report = this.framework.getReport();
        console.log('\n' + '═'.repeat(55));
        console.log('  🌊 DOLPHIN MOBILE PLATFORM - BUILD REPORT');
        console.log('═'.repeat(55));
        console.log(`  App:         ${this._name} v${this._version}`);
        console.log(`  Platform:    ${report.platform}`);
        console.log(`  Screens:     ${report.screens.count}`);
        report.screens.list.forEach(s => {
            console.log(`    • ${s.name} (${s.size} bytes, compiled in ${s.compileTime})`);
        });
        console.log(`  Components:  ${report.components.count}`);
        console.log(`  Total Size:  ${report.totalBinarySize}`);
        console.log(`  Memory:      ${report.memory}`);
        console.log(`  Speed:       ${report.speedup}`);
        console.log(`  Build Time:  ${new Date().toLocaleString()}`);
        console.log('═'.repeat(55));
        console.log('  ✅ Ready for deployment on Android & iOS');
        console.log('═'.repeat(55) + '\n');
        return this;
    }
}

module.exports = { DolphinFramework, DolphinApp };

// ─────────────────────────────────────────────────────────────────────────────
// NATIVE JSX COMPONENTS
// These are plain JS functions. When used in app.jsx and compiled by Babel:
//   <GradientCard title="Titan" from="blue-140" to="indigo-180" />
// becomes:
//   React.createElement(GradientCard, { title, from, to })
// HybridParser._reactElementToSchema() calls GradientCard(props) and gets
// a plain Dolphin native schema object, which is then compiled to binary.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 🌈 GradientCard - A card with a gradient background.
 * Props: title, subtitle, from (color), to (color), children
 */
function GradientCard({ title, subtitle, from: fromColor, to: toColor, children }) {
    const childNodes = [];
    if (title) {
        childNodes.push({ type: 'Text', text: title, color: 'white', size: 20 });
    }
    if (subtitle) {
        childNodes.push({ type: 'Text', text: subtitle, color: 'white', size: 12 });
    }
    // Resolve any JSX children passed in
    if (children) {
        const arr = Array.isArray(children) ? children : [children];
        arr.forEach(c => { if (c) childNodes.push(c); });
    }
    const from = fromColor || 'blue-140';
    const to   = toColor   || 'indigo-180';
    return {
        type:      'Card',
        gradient:  `gradient-${from}-${to}-135`,
        p:         20,
        m:         8,
        radius:    18,
        elevation: 6,
        children:  childNodes
    };
}

/**
 * 🪟 NativeView - Thin wrapper that passes props straight to a Dolphin schema.
 */
function NativeView({ type = 'Container', children, ...rest }) {
    const arr = (children
        ? (Array.isArray(children) ? children : [children])
        : []).flat(Infinity);
    return { type, children: arr.filter(Boolean), ...rest };
}

/**
 * 📱 View - Fundamental layout component
 */
function View(props) { return NativeView({ type: 'Container', ...props }); }
function Text(props) { return NativeView({ type: 'Text', ...props }); }
function Card(props) { return NativeView({ type: 'Card', ...props }); }
function Button(props) { return NativeView({ type: 'Button', ...props }); }
function Image(props) { return { type: 'Image', ...props }; }
function Column(props) { return NativeView({ type: 'Column', ...props }); }
function Row(props) { return NativeView({ type: 'Row', ...props }); }

/**
 * 📜 ScrollView - Scrollable container
 */
function ScrollView(props) { return NativeView({ type: 'ListView', ...props }); }

function Stack(props) { return NativeView({ type: 'Stack', ...props }); }
function GridView(props) { return NativeView({ type: 'GridView', ...props }); }
function TextField(props) { return NativeView({ type: 'TextField', ...props }); }
function Checkbox(props) { return NativeView({ type: 'Checkbox', ...props }); }
function Select(props) { return NativeView({ type: 'Select', ...props }); }

module.exports = {
    DolphinFramework,
    DolphinApp,
    GradientCard,
    NativeView,
    View,
    Text,
    Card,
    Button,
    Image,
    Row,
    Column,
    ScrollView,
    Stack,
    GridView,
    TextField,
    Checkbox,
    Select
};
