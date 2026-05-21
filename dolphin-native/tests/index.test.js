const dolphinNative = require('../src/index');

describe('dolphin-native exports', () => {
    it('should export all core modules', () => {
        expect(dolphinNative.DolphinCSS).toBeDefined();
        expect(dolphinNative.BinStore).toBeDefined();
        expect(dolphinNative.LightBinStore).toBeDefined();
        expect(dolphinNative.DolphinCompiler).toBeDefined();
        expect(dolphinNative.HTMLParser).toBeDefined();
        expect(dolphinNative.HybridParser).toBeDefined();
        expect(dolphinNative.DolphinError).toBeDefined();
        expect(dolphinNative.AlignmentUtils).toBeDefined();
        expect(dolphinNative.DolphinCLI).toBeDefined();
    });

    it('should export framework and integration modules', () => {
        expect(dolphinNative.DolphinFramework).toBeDefined();
        expect(dolphinNative.DolphinRouter).toBeDefined();
        expect(dolphinNative.UniversalUIImporter).toBeDefined();
        expect(dolphinNative.Integration).toBeDefined();
    });

    it('should export constants', () => {
        expect(dolphinNative.MAPPING).toBeDefined();
        expect(dolphinNative.VERSION).toBeDefined();
        expect(dolphinNative.DEFAULT_CONFIG).toBeDefined();
        expect(dolphinNative.MAGIC_BYTES).toBeDefined();
        expect(dolphinNative.PLATFORM_CONFIG).toBeDefined();
    });

    describe('Factory Methods', () => {
        it('should have factory method create()', () => {
            expect(typeof dolphinNative.create).toBe('function');
            const instance = dolphinNative.create();
            expect(instance).toBeInstanceOf(dolphinNative.DolphinCSS);
            instance.destroy();
        });

        it('should have factory method createStore()', () => {
            expect(typeof dolphinNative.createStore).toBe('function');
            const store = dolphinNative.createStore();
            expect(store).toBeInstanceOf(dolphinNative.LightBinStore);
        });

        it('should have factory method createRouter()', () => {
            expect(typeof dolphinNative.createRouter).toBe('function');
            const router = dolphinNative.createRouter();
            expect(router).toBeInstanceOf(dolphinNative.DolphinRouter);
        });
    });

    describe('Utility Methods', () => {
        it('should provide utility for compileForPlatform', () => {
            expect(typeof dolphinNative.compileForPlatform).toBe('function');
        });

        it('should provide utility for toCHeader', () => {
            expect(typeof dolphinNative.toCHeader).toBe('function');
        });

        it('should provide utility for compileHTML', () => {
            expect(typeof dolphinNative.compileHTML).toBe('function');
        });

        it('should provide utility for parseBinary', () => {
            expect(typeof dolphinNative.parseBinary).toBe('function');
        });
    });

    describe('Health check and Info', () => {
        it('should return health status', () => {
            expect(typeof dolphinNative.health).toBe('function');
            const healthStatus = dolphinNative.health();
            
            expect(healthStatus.status).toBe('OK');
            expect(healthStatus.version).toBe(dolphinNative.VERSION);
            expect(healthStatus.crossPlatform).toBe(true);
            expect(Array.isArray(healthStatus.supportedPlatforms)).toBe(true);
            expect(typeof healthStatus.timestamp).toBe('string');
        });

        it('should list supported platforms', () => {
            expect(Array.isArray(dolphinNative.platforms)).toBe(true);
            expect(dolphinNative.platforms.length).toBeGreaterThan(0);
        });
    });
});
