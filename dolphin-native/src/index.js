'use strict';

// Core modules
const DolphinCSS = require('./core/DolphinCSS');
const BinStore = require('./store/BinStore');
const LightBinStore = require('./store/LightBinStore');
const DolphinCompiler = require('./compiler/DolphinCompiler');
const HTMLParser = require('./parser/HTMLParser');
const HybridParser = require('./parser/HybridParser');
const DolphinError = require('./errors/DolphinError');
const AlignmentUtils = require('./utils/AlignmentUtils');
const DolphinCLI = require('./cli/DolphinCLI');

// Framework modules
const DolphinFramework = require('./framework/DolphinFramework');
const { DolphinRouter } = require('./router/DolphinRouter');
const UniversalUIImporter = require('./ui/UniversalUIImporter');
const Integration = require('./integration');

// Constants
const { MAPPING } = require('./constants/mappings');
const { MAGIC_BYTES, PLATFORM_CONFIG } = require('./constants/platforms');
const { VERSION, DEFAULT_CONFIG } = require('./constants/defaults');

// Framework components
const components = require('./framework/components');

module.exports = {
    // Core
    DolphinCSS,
    BinStore,
    LightBinStore,
    DolphinCompiler,
    HTMLParser,
    HybridParser,
    DolphinError,
    AlignmentUtils,
    DolphinCLI,
    
    // Framework
    DolphinFramework,
    DolphinRouter,
    UniversalUIImporter,
    Integration,
    
    // Components
    ...components,
    
    // Constants
    MAPPING,
    VERSION,
    DEFAULT_CONFIG,
    MAGIC_BYTES,
    PLATFORM_CONFIG,
    
    // Factory
    create: (config) => new DolphinCSS(config),
    createApp: (config) => DolphinFramework.DolphinFramework.createApp(config),
    createStore: (config) => new LightBinStore(config),
    createRouter: (config) => new DolphinRouter(config),
    
    // Utilities
    compileForPlatform: (html, platform, options = {}) => {
        const i = new DolphinCSS({ ...options, platform });
        const r = i.compileForPlatform(html, platform, options);
        i.destroy();
        return r;
    },
    
    toCHeader: (binary, name, options = {}) => {
        const i = new DolphinCSS(options);
        const r = i.toCHeader(binary, name, options);
        i.destroy();
        return r;
    },
    
    compileHTML: (html, options = {}) => {
        const i = new DolphinCSS(options);
        const r = i.compile(html, options);
        i.destroy();
        return r;
    },
    
    parseBinary: (binary, options = {}) => {
        const i = new DolphinCSS(options);
        const r = i.parse(binary, options);
        i.destroy();
        return r;
    },
    
    version: VERSION,
    platforms: Object.keys(PLATFORM_CONFIG),
    
    health: () => ({
        status: 'OK',
        version: VERSION,
        timestamp: new Date().toISOString(),
        crossPlatform: true,
        supportedPlatforms: Object.keys(PLATFORM_CONFIG)
    })
};