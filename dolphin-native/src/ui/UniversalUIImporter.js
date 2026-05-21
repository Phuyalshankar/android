'use strict';

const ub = require('../framework/ub');

/**
 * 🌐 UniversalUIImporter - Titan 16-byte Protocol Mapper
 * TRUE 10-day work version with STRICT STRING ALIGNMENT.
 */
class UniversalUIImporter {
    constructor() {
        this.stringPool = [];
        this.cdns = [];
        // Dynamic component registry — developers can add custom components here
        this.customComponents = new Map();
        console.log('🌐 Universal UI Importer Initialized');
    }

    /**
     * Register a custom component type code.
     * Equivalent to defining a new PlatformView in Flutter.
     *
     * @param {string} typeName  - Component tag name, e.g. 'RatingBar'
     * @param {number} typeCode  - 1-byte opcode, e.g. 0x51
     *
     * Example:
     *   importer.registerComponent('RatingBar', 0x51);
     *   importer.registerComponent('MapView', 0x52);
     */
    registerComponent(typeName, typeCode) {
        if (typeof typeCode !== 'number' || typeCode < 0 || typeCode > 255) {
            throw new Error(`Invalid typeCode ${typeCode} for component '${typeName}'. Must be 0x00–0xFF.`);
        }
        this.customComponents.set(typeName, typeCode);
        this.customComponents.set(typeName.toLowerCase(), typeCode);
        console.log(`✅ [Dolphin] Registered custom component: '${typeName}' → 0x${typeCode.toString(16).padStart(2,'0').toUpperCase()}`);
    }

    setCDNs(cdns) {
        this.cdns = Array.isArray(cdns) ? cdns : [];
        if (this.cdns.length > 0) {
            console.log(`📡 Registered ${this.cdns.length} external UI CDNs`);
        }
    }

    importSchema(schema, options = {}) {
        const binaries = [];
        const stringPool = [];

        const process = (comp) => {
            // Babel/React compatibility: extract from comp.props if present
            const compType = comp.props && comp.props.type ? comp.props.type : comp.type;
            const tw = comp.props && comp.props.className ? comp.props.className : (comp.tw || comp.className || '');

            const explicitProps = comp.props ? { ...comp.props } : { ...comp };
            const twProps = ub.parseTW(tw);
            const styleProps = explicitProps.style || {};

            // PRIORITY: styleProps > explicitProps > twProps
            const props = { ...twProps, ...explicitProps, ...styleProps };
            if (compType && compType !== 'div') props.type = compType;

            // DEFAULT ORIENTATIONS for Native Components
            if (props.type === 'Row' && props.orientation === undefined) props.orientation = 'horizontal';
            if (props.type === 'Column' && props.orientation === undefined) props.orientation = 'vertical';

            const spacing = ub.parseSpacing(props.p || props.m || props.padding || props.margin || tw);
            const s = { ...spacing };

            // Padding mapping
            if (props.p !== undefined) { const ps = ub.parseSpacing(props.p); s.t = ps.t; s.r = ps.r; s.b = ps.b; s.l = ps.l; }
            if (props.pt !== undefined) s.t = props.pt;
            if (props.pr !== undefined) s.r = props.pr;
            if (props.pb !== undefined) s.b = props.pb;
            if (props.pl !== undefined) s.l = props.pl;

            // Margin mapping
            if (props.m !== undefined) { const ms = ub.parseSpacing(props.m); s.mt = ms.t; s.mr = ms.r; s.mb = ms.b; s.ml = ms.l; }
            else { s.mt = 0; s.mr = 0; s.mb = 0; s.ml = 0; }
            if (props.mt !== undefined) s.mt = props.mt;
            if (props.mr !== undefined) s.mr = props.mr;
            if (props.mb !== undefined) s.mb = props.mb;
            if (props.ml !== undefined) s.ml = props.ml;

            const bin = Buffer.alloc(16);

            // Byte 1: Type Code
            const typeCode = this.getComponentCode(props.type);
            bin[1] = typeCode & 0xFF;

            const isTextType = (typeCode === 0x1D || typeCode === 0x16 || typeCode === 0x10);

            // Byte 0: Gravity (0-3) | Flex (4-7)
            const gravity = props.items === 'center' ? 0x02 : (props.items === 'end' ? 0x03 : 0x01);
            const flex = Math.min(props.flex || 0, 15);
            bin[0] = gravity | (flex << 4);

            // Byte 2: Shade
            let bg = props.backgroundColor || props.bg;
            if (!bg && isTextType) bg = 'transparent';
            bin[2] = ub.getShade(bg || 'transparent');

            // Byte 3: Color
            bin[3] = ub.getColor(bg || 'transparent');

            // Bytes 4-7: Padding (T, R, B, L)
            bin[4] = s.t; bin[5] = s.r; bin[6] = s.b; bin[7] = s.l;

            // Bytes 8-11: Margin (T, R, B, L)
            bin[8] = s.mt; bin[9] = s.mr; bin[10] = s.mb; bin[11] = s.ml;

            // Byte 12: Contextual Packing
            const speed = Math.min(props.animationSpeed || 4, 7);

            if (isTextType) {
                const shade = ub.getShade(props.color || props.textColor);
                let shadeSentinel = Math.floor(shade / 8) & 0x1F;
                if (shade === 254) shadeSentinel = 31;
                if (shade === 253) shadeSentinel = 30;
                if (shade === 252) shadeSentinel = 29;
                // Byte 12: [Speed 3 bits | Shade 5 bits]
                bin[12] = (shadeSentinel & 0x1F) | ((speed & 0x07) << 5);
            } else {
                // For GridView, use gap as column count
                let gapVal = Math.min(Math.floor((props.gap || 0) / 4), 15);
                if (props.type === 'GridView' || props.type === 'Grid') {
                    gapVal = props.columns || 2;
                }
                const orientation = (props.type === 'Row' || props.orientation === 'horizontal') ? 1 : 0;
                // Byte 12: [Gap 4 bits | Orientation 4 bits]
                // Match ViewFactory.kt: val gap = (bin[12].toInt() shr 4) and 0x0F; val orientation = bin[12].toInt() and 0x0F
                bin[12] = (orientation & 0x0F) | ((gapVal & 0x0F) << 4);
            }

            // ─── EXTRACT TEXT CONTENT ───
            const rawChildren = props.children || (props.props && props.props.children) || [];
            const childArr = Array.isArray(rawChildren) ? rawChildren : (rawChildren ? [rawChildren] : []);

            // Recursive helper to flatten all text content
            const flattenText = (items) => {
                return items.map(c => {
                    if (typeof c === 'string' || typeof c === 'number') return String(c);
                    if (c && typeof c === 'object') {
                        if (c.text) return c.text;
                        if (c.props && c.props.text) return c.props.text;
                        const nested = c.children || (c.props && c.props.children) || [];
                        if (nested) return flattenText(Array.isArray(nested) ? nested : [nested]);
                    }
                    return '';
                }).join('');
            };

            if (isTextType && !props.text && !props.content) {
                props.text = flattenText(childArr).trim();
            }

            if (props.text) {
                console.log(`   [UI] ${props.type} text extracted: "${props.text}"`);
            }

            // Byte 13: Text Color / Child Count
            if (isTextType) {
                bin[13] = ub.getColor(props.color || props.textColor);
            } else {
                // Count exactly the same children that will be recursively processed
                let count = 0;
                childArr.forEach(child => {
                    if (child && typeof child === 'object' && child.type) {
                        count++;
                    } else if (typeof child === 'string' && child.trim().length > 0) {
                        count++;
                    }
                });
                bin[13] = count & 0xFF;
            }

            // Byte 14: Radius (Full 8 bits)
            bin[14] = (props.borderRadius || props.radius || 0) & 0xFF;

            // Byte 15: Signature / Animation / Gradient Bits
            // Bit 0: Gradient | Bit 4: Animation ACTIVE | Bit 7: Loop
            const animBits = ub.packAnimation(props.animation);
            let sig = animBits;

            if (props.scrollX || props.overflowX === 'scroll' || props.overflowX === 'auto' || String(props.className).includes('scroll-x')) {
                sig |= 0x02;
                // Upgrade Container, Row, or Column to Native Horizontal ListView for horizontal scroll support (opcode 0x20)
                if (bin[1] === 0x12 || bin[1] === 0x13 || bin[1] === 0x14) {
                    bin[1] = 0x20;
                }
            } else if (props.scrollable || props.scroll || props.overflow === 'scroll' || props.overflow === 'auto' || props.scrollY || props.overflowY === 'scroll' || props.overflowY === 'auto' || String(props.className).includes('scroll-y')) {
                sig |= 0x02;
                // Upgrade Container or Column to Native ListView for scroll support
                if (bin[1] === 0x12 || bin[1] === 0x13 || bin[1] === 0x14) {
                    bin[1] = 0x1E;
                }
            }
            if (props.gradient) sig |= 0x01;
            if (props.border) sig |= 0x04;

            // Bit 3: Dynamic Styling — only activate when bindings are genuinely present
            const hasBindings = props.bindings && typeof props.bindings === 'object' && Object.keys(props.bindings).length > 0;
            if (hasBindings) sig |= 0x08;

            bin[15] = sig;

            console.log(`   [UI] Byte15(Sig): ${bin[15].toString(16)}, Byte12(Shade/Grav): ${bin[12]}, Byte13(Color/Count): ${bin[13]}`);
            binaries.push(bin);

            // ─── STRICT STRING ALIGNMENT ──────────────────────────
            // Byte 16+: String Data (width|height|elevation, then component specific)
            const w = props.width || 0;
            const h = props.height || 0;
            const elevation = props.elevation || 0;
            const size = props.size || 0;
            stringPool.push(`${Math.round(w)}|${Math.round(h)}|${Math.round(elevation)}|${Math.round(size)}`);

            // Advanced Feature Strings (Gradient, Animation) pushed after size
            if (sig & 0x01) {
                const rawGrad = props.gradient || '';
                stringPool.push(ub.normalizeGradient(rawGrad));
            }

            // If dynamic styling is active (sig Bit 3), push the descriptor
            if (sig & 0x08) {
                const descriptor = Object.entries(props.bindings)
                    .map(([prop, key]) => `${prop}:${key}`)
                    .join('|');
                stringPool.push(descriptor);
            }

            if (sig & 0x10) {
                if (typeof props.animation === 'string' && props.animation !== '') {
                    stringPool.push(props.animation);
                } else {
                    // If it's an object/binary (sig Bit 4 is on), push empty string to maintain alignment
                    stringPool.push('');
                }
            }

            switch (typeCode) {
                case 0x1D: // AppBar: action, title
                    stringPool.push(props.action || '');
                    let appTitle = props.title || props.text || '';
                    stringPool.push(appTitle || flattenText(childArr).trim());
                    break;
                case 0x16: // Text: content (or stateKey binding)
                    if (props.stateKey) {
                        const init = props.initial !== undefined ? props.initial : 0;
                        stringPool.push(`stateKey:${props.stateKey}|${init}`);
                    } else {
                        let txt = props.text || props.content || '';
                        if (!txt) txt = flattenText(childArr).trim();

                        // Detect [stateKey:key] inside text
                        if (txt && typeof txt === 'string' && txt.includes('[stateKey:')) {
                            const match = txt.match(/\[stateKey:(.*?)\]/);
                            if (match) {
                                const key = match[1];
                                if (txt.trim() === `[stateKey:${key}]`) {
                                    stringPool.push(`stateKey:${key}|0`);
                                } else {
                                    stringPool.push(txt);
                                }
                            } else {
                                stringPool.push(txt);
                            }
                        } else {
                            const finalTxt = String(txt || '');
                            // Safety: Ensure text content never looks like a meta string accidentally (e.g. 0|0|0|0)
                            // This prevents the runtime from misinterpreting text as layout metadata.
                            if (finalTxt.match(/^\d+\|\d+\|\d+\|\d+$/)) {
                                stringPool.push(" " + finalTxt);
                            } else {
                                stringPool.push(finalTxt);
                            }
                        }
                    }
                    break;
                case 0x10: // Button: action, text, icon
                    stringPool.push(props.action || '');
                    stringPool.push(props.text || flattenText(childArr).trim() || '');
                    stringPool.push(props.icon || props.iconName || '');
                    break;
                case 0x12: // Container: action
                case 0x13: // Column: action
                case 0x14: // Row: action
                case 0x11: // Card: action
                case 0x15: // Stack: action  ← was missing!
                case 0x20: // Modal: action  ← was missing!
                case 0x21: // Form: action   ← was missing!
                case 0x22: // GridView: action ← was missing!
                case 0x1E: // ListView: action
                    stringPool.push(props.action || props.onClick || '');
                    break;
                case 0x1A: // Switch: action/stateKey, label
                    stringPool.push(props.stateKey || props.action || '');
                    stringPool.push(props.label || '');
                    break;
                case 0x19: // Slider: action/stateKey, label
                    stringPool.push(props.stateKey || props.action || '');
                    stringPool.push(props.label || '');
                    break;
                case 0x1B: // Checkbox: action/stateKey, label
                case 0x1F: // Radio: action/stateKey, label
                    stringPool.push(props.stateKey || props.action || '');
                    stringPool.push(props.label || '');
                    break;
                case 0x40: // File Upload: action, label
                    stringPool.push(props.action || '');
                    stringPool.push(props.label || '');
                    break;
                case 0x1C: // Select: action/stateKey, label, options, initialValue
                    stringPool.push(props.stateKey || props.action || '');
                    stringPool.push(props.label || '');
                    stringPool.push(Array.isArray(props.options) ? props.options.join(',') : (props.options || ''));
                    stringPool.push(props.value || '');
                    break;
                case 0x30: // Camera
                case 0x31: // Microphone
                case 0x32: // Location
                case 0x33: // Bluetooth
                case 0x34: // Haptics
                case 0x35: // Battery
                case 0x36: // Sensors
                case 0x37: // WebRTCVideo
                case 0x38: // WebRTCAudio
                    stringPool.push(props.stateKey || props.action || '');
                    stringPool.push(props.config || '');
                    break;
                case 0x17: // Image: url
                    stringPool.push(props.src || props.url || '');
                    break;
                case 0x18: // TextField: stateKey, label, hint, type, variant, icon
                    stringPool.push(props.stateKey || '');
                    stringPool.push(props.label || '');
                    stringPool.push(props.hint || props.placeholder || '');
                    stringPool.push(props.inputType || props.type || 'text');
                    stringPool.push(props.variant || 'outlined');
                    let iconL = props.icon || props.iconLeft || props.startIcon || '';
                    let iconR = props.iconRight || props.endIcon || '';
                    let iconColorL = ub.resolveColorToHex(props.iconColor || props.iconColorLeft || props.startIconColor || '');
                    let iconColorR = ub.resolveColorToHex(props.iconColorRight || props.endIconColor || '');
                    let iconSize = props.iconSize || '';
                    stringPool.push(`${iconL}|${iconR}|${iconColorL}|${iconColorR}|${iconSize}`);
                    break;
            }

            // ─── RECURSIVE PROCESSING (Containers Only) ───
            // Use the same childArr built above to guarantee count == recursion iterations.
            // Leaf nodes (Text, Button, Image, etc.) should NOT have their children processed
            // as separate Titan 16-byte blocks. This maintains strict binary alignment.
            const CONTAINER_TYPES = new Set([
                'Column', 'Row', 'Card', 'Container', 'ListView', 'GridView', 'Modal', 'Form', 'Stack',
                'div', 'ul', 'li', 'ol', 'form', 'a', 'section', 'header', 'footer', 'main',
                'column', 'row', 'card', 'container', 'listview', 'gridview', 'modal', 'form', 'stack'
            ]);
            if ((CONTAINER_TYPES.has(props.type) || CONTAINER_TYPES.has(compType)) && !isTextType) {
                childArr.forEach(child => {
                    if (child && typeof child === 'object' && child.type) {
                        process(child);
                    } else if (typeof child === 'string' && child.trim().length > 0) {
                        // Auto-wrap raw strings in Text component
                        process({ type: 'Text', props: { text: child } });
                    }
                });
            }
        };

        process(schema);

        return {
            binaries,
            stringData: Buffer.from(stringPool.length > 0 ? stringPool.join('\0') + '\0' : '', 'utf8')
        };
    }

    /**
     * Import an array of Titan Nodes (from BinCSS/StreamProcessor)
     */
    importTitanNodes(nodes, options = {}) {
        const binaries = [];
        const stringPool = [];

        nodes.forEach(node => {
            const bin = Buffer.alloc(16);

            // Byte 1: Type
            const typeCode = this.getComponentCode(node.type || node.tagName);
            bin[1] = typeCode;

            // Byte 0: Gravity/Flex (BinCSS nodes usually have absolute x/y, but we map them)
            bin[0] = 0x01; // Default gravity

            // Style mapping from BinCSS node.styles
            const styles = node.styles || {};

            // Byte 2 & 3: Color/Shade from backgroundColor
            const bgColor = styles.backgroundColor || 'transparent';
            bin[2] = ub.getShade(bgColor);
            bin[3] = ub.getColor(bgColor);

            // Bytes 4-11: Spacing
            const p = ub.parseSpacing(styles.padding);
            const m = ub.parseSpacing(styles.margin);
            bin[4] = p.t; bin[5] = p.r; bin[6] = p.b; bin[7] = p.l;
            bin[8] = m.t; bin[9] = m.r; bin[10] = m.b; bin[11] = m.l;

            // Byte 13: Text Color / Child Count
            if (node.isText || node.isButton) {
                bin[13] = ub.getColor(styles.color || '#000000');
            } else {
                bin[13] = (node.children ? node.children.length : 0) & 0xFF;
            }

            // Byte 14: Radius
            bin[14] = parseInt(styles.borderRadius) || 0;

            // Byte 15: Signature
            let sig = 0x00;
            if (styles.border || styles.borderWidth) sig |= 0x04;
            bin[15] = sig;

            binaries.push(bin);

            // String Data Alignment
            const w = node.w || 0;
            const h = node.h || 0;
            const x = node.x || 0;
            const y = node.y || 0;

            // We use the string pool to store coordinates and sizes for absolute positioning
            stringPool.push(`${x}|${y}|${w}|${h}`);

            // Component specific strings
            if (node.isText || node.isButton) {
                stringPool.push(node.text || '');
            } else if (node.isImage) {
                stringPool.push(node.src || '');
            } else {
                stringPool.push(''); // Placeholder
            }
        });

        return {
            binaries,
            stringData: Buffer.from(stringPool.length > 0 ? stringPool.join('\0') + '\0' : '', 'utf8')
        };
    }

    getComponentCode(type) {
        if (!type) return 0x12; // Default to Container

        // 1. Check dynamic custom registry first (developer-registered components)
        if (this.customComponents.has(type)) return this.customComponents.get(type);
        const lcType = typeof type === 'string' ? type.toLowerCase() : '';
        if (this.customComponents.has(lcType)) return this.customComponents.get(lcType);

        // 2. Built-in component map
        const map = {
            // Native/Flutter Style
            'Button': 0x10,
            'Card': 0x11,
            'Container': 0x12,
            'Column': 0x13,
            'Row': 0x14,
            'View': 0x12, // Alias for Container
            'Stack': 0x15,
            'Text': 0x16,
            'Image': 0x17,
            'TextField': 0x18,
            'Slider': 0x19,
            'VideoPlayer': 0x50, // Custom Plugin
            'Switch': 0x1A,
            'Checkbox': 0x1B,
            'Select': 0x1C,
            'AppBar': 0x1D,
            'ListView': 0x1E,
            'GridView': 0x22, // Move GridView to 0x22 to avoid conflict with Radio
            'Radio': 0x1F,
            'RadioButton': 0x1F,
            'Modal': 0x20,
            'Form': 0x21,

            // HTML Style
            'div': 0x12,
            'header': 0x1D, // Map HTML header to AppBar
            'span': 0x16, // Treat span as Text
            'p': 0x16, // Treat p as Text
            'h1': 0x16, 'h2': 0x16, 'h3': 0x16, 'h4': 0x16, 'h5': 0x16, 'h6': 0x16,
            'ul': 0x13, // Treat ul as Column
            'li': 0x12, // Treat li as Container
            'ol': 0x13,
            'a': 0x12,
            'img': 0x17,
            'button': 0x10,
            'input': 0x18,

            // IoT / Hardware
            'FileUpload': 0x40,
            'Camera': 0x30,
            'Microphone': 0x31,
            'Location': 0x32,
            'Bluetooth': 0x33,
            'Haptics': 0x34,
            'Battery': 0x35,
            'Sensors': 0x36,
            'WebRTCVideo': 0x37,
            'WebRTCAudio': 0x38
        };

        // Handle case-insensitive matching for HTML tags
        const normalized = (typeof type === 'string') ? type.toLowerCase() : '';
        const foundKey = Object.keys(map).find(k => k.toLowerCase() === normalized);
        if (foundKey) return map[foundKey];

        return map[type] || 0x12;
    }

    _convertSingleComponent(schema, platform = 'UNIVERSAL') {
        const result = this.importSchema(schema);
        return result.binaries[0] || Buffer.alloc(16);
    }
}

module.exports = UniversalUIImporter;