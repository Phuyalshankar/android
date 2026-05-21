'use strict';

/**
 * 🎨 ub.js - Universal Utility Styling for Dolphin Native
 *
 * Full Tailwind CSS v3 class support:
 *   Layout:      w-, h-, max-w-, min-w-, max-h-, min-h-, flex, grid-cols-
 *   Spacing:     p-, m-, px-, py-, pt-, pb-, pl-, pr-, mx-, my-, mt-, mb-, ml-, mr-, gap-
 *   Typography:  text-, font-, tracking-, leading-, italic, uppercase, lowercase, capitalize
 *   Colors:      bg-, text-, border-, opacity-
 *   Borders:     rounded-, border, border-*
 *   Effects:     shadow, elevation-, z-
 *   Display:     flex, flex-col, flex-row, flex-wrap, grid, absolute, relative, overflow-
 *   Alignment:   items-, justify-, self-, place-items-
 *   Flex/Grid:   flex-1, grow, shrink, basis-, flex-wrap, flex-nowrap, grid-cols-
 *   Interaction: cursor-, select-, pointer-events-
 *   Image:       object-fit, object-position
 */

const ub = {
    getColor(name) {
        if (!name || name === 'transparent') return 0;
        
        let cleanName = String(name).replace('gradient-', '').replace('btn-', '').replace('bg-', '');
        
        if (cleanName.includes('stateKey:')) {
            cleanName = cleanName.split('-stateKey:')[0];
        }

        const base = cleanName.split('-')[0].toLowerCase();

        const colors = {
            'blue': 1, 'primary': 1,
            'green': 2, 'success': 2, 'emerald': 2,
            'indigo': 3,
            'red': 4, 'danger': 4, 'rose': 4,
            'orange': 5, 'warning': 5,
            'amber': 6,
            'gray': 7, 'secondary': 7, 'light': 7,
            'teal': 8,
            'black': 9, 'dark': 9,
            'white': 10,
            'cyan': 11, 'info': 11,
            'pink': 12,
            'purple': 13, 'violet': 13,
            'yellow': 14,
            'lime': 15,
            'fuchsia': 17,
            'sky': 19,
            'slate': 20, 'zinc': 21, 'neutral': 22, 'stone': 23,
            'transparent': 0,
        };
        
        return colors[base] !== undefined ? colors[base] : 1;
    },

    getShade(name) {
        if (!name || name === 'transparent') return 0;
        
        const str = String(name);
        if (str === 'white') return 128;
        if (str === 'black') return 128;

        let cleanStr = str;
        if (str.includes('stateKey:')) {
            cleanStr = str.split('-stateKey:')[0];
        }
        
        const parts = cleanStr.split('-');
        for (let part of parts) {
            const val = parseInt(part);
            if (!isNaN(val)) {
                return this.normalizeShade(val);
            }
        }
        
        if (str.includes('light')) return 200;
        if (str.includes('dark')) return 40;
        
        return 128;
    },

    normalizeShade(val) {
        const map = {50:20, 100:40, 200:70, 300:100, 400:128, 500:150, 600:180, 700:200, 800:220, 900:240, 950:250};
        if (map[val] !== undefined) return map[val];
        if (val <= 255) return val;
        return Math.max(0, Math.min(255, Math.round(val * 0.255)));
    },

    normalizeGradient(gradStr) {
        if (!gradStr || !gradStr.startsWith('gradient-')) return gradStr;
        
        const parts = gradStr.split('-');
        const normalized = ['gradient'];
        
        for (let i = 1; i < parts.length; i++) {
            const part = parts[i];
            const num = parseInt(part);
            const isAngle = (i === parts.length - 1) && (num % 45 === 0 || num === 90 || num === 270);
            
            if (!isNaN(num) && !isAngle && num >= 50 && num <= 950) {
                normalized.push(this.normalizeShade(num));
            } else {
                normalized.push(part);
            }
        }
        
        return normalized.join('-');
    },

    parseSpacing(val) {
        const s = { t: 0, r: 0, b: 0, l: 0 };
        if (val === undefined || val === null || val === '') return s;
        
        if (typeof val === 'number') {
            return { t: val, r: val, b: val, l: val };
        }
        
        const str = String(val);
        if (!isNaN(parseInt(str)) && !str.includes(' ')) {
            const v = parseInt(str);
            return { t: v, r: v, b: v, l: v };
        }

        const parts = str.split(/\s+/).map(p => parseInt(p) || 0);
        if (parts.length === 1) { s.t = s.r = s.b = s.l = parts[0]; }
        else if (parts.length === 2) { s.t = s.b = parts[0]; s.r = s.l = parts[1]; }
        else if (parts.length === 4) { s.t = parts[0]; s.r = parts[1]; s.b = parts[2]; s.l = parts[3]; }
        
        return s;
    },

    /**
     * Parse Tailwind CSS classes into Dolphin Native props.
     * Full Tailwind v3 coverage.
     *
     * @param {string} tw - Space-separated Tailwind class string
     * @returns {object} props
     */
    parseTW(tw) {
        if (!tw || typeof tw !== 'string') return {};
        const props = { bindings: {} };

        const parseSpVal = (str) => {
            if (!str) return 0;
            let clean = str;
            if (clean.startsWith('[') && clean.endsWith(']')) {
                clean = clean.slice(1, -1);
            }
            const val = parseInt(clean);
            if (isNaN(val)) return 0;
            if (clean.endsWith('px') || str.includes('[')) {
                return val;
            }
            return val * 4;
        };

        // Parse arbitrary Tailwind value e.g. [32px] → 32, [2rem] → 32, [16] → 64
        const parseArbitrary = (str) => {
            if (!str) return null;
            let s = str.trim();
            if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1).trim();
            if (s.endsWith('px')) return parseInt(s);
            if (s.endsWith('rem')) return Math.round(parseFloat(s) * 16);
            if (s.endsWith('%')) return null;
            const v = parseInt(s);
            return isNaN(v) ? null : v * 4;
        };

        tw.split(/\s+/).forEach(p => {
            if (!p || p.startsWith('//')) return;

            // ── dark: prefix → auto theme support ─────────────────────────
            if (p.startsWith('dark:')) {
                const inner = p.slice(5);
                if (!props.darkProps) props.darkProps = {};
                const darkParsed = ub.parseTW(inner);
                Object.assign(props.darkProps, darkParsed);
                delete props.darkProps.bindings;
                props.autoTheme = true;
                return;
            }

            // ── invert ────────────────────────────────────────────────────
            if (p === 'invert') { props.invert = true; return; }
            if (p === 'invert-0') { props.invert = false; return; }

            // ── State bindings ────────────────────────────────────────────
            if (p.includes('stateKey:')) {
                let key = '';
                if (p.includes('[stateKey:')) {
                    const match = p.match(/\[stateKey:(.*?)\]/);
                    if (match) key = match[1];
                } else {
                    const parts = p.split('stateKey:');
                    key = parts[1];
                }
                if (key) {
                    if (p.startsWith('bg-')) props.bindings.bgShade = key;
                    if (p.startsWith('text-')) {
                        if (p.includes('xs') || p.includes('sm') || p.includes('lg') || p.includes('xl') || p.includes('px') || p.includes('[')) {
                            props.bindings.textSize = key;
                        } else {
                            props.bindings.textColor = key;
                        }
                    }
                    if (p.startsWith('opacity-')) props.bindings.alpha = key;
                }
            }

            // ── Native / Flutter type shortcuts ───────────────────────────
            if (p === 'd-flex' || p === 'flex-row' || p === 'flex') { props.type = 'Row'; props.orientation = 'horizontal'; }
            if (p === 'd-column' || p === 'flex-column' || p === 'flex-col' || p === 'Column') { props.type = 'Column'; props.orientation = 'vertical'; }
            if (p === 'Stack') { props.type = 'Stack'; }
            if (p === 'Grid' || p === 'GridView' || p === 'grid') { props.type = 'GridView'; }
            if (p === 'Box' || p === 'Container') { props.type = 'Container'; }

            // ── Bootstrap shortcuts ───────────────────────────────────────
            if (p === 'container' || p === 'container-fluid') { props.type = 'Container'; props.p = 16; props.width = -1; }
            if (p === 'row') { props.type = 'Row'; props.orientation = 'horizontal'; }
            if (p === 'btn') { props.type = 'Button'; props.p = 12; props.radius = 8; }
            if (p.startsWith('btn-')) { props.type = 'Button'; props.bg = p.substring(4) + '-140'; }
            if (p === 'card') { props.type = 'Card'; props.p = 16; props.radius = 12; }

            // ── Display / Position ────────────────────────────────────────
            if (p === 'hidden' || p === 'invisible') props.hidden = true;
            if (p === 'block' || p === 'inline-block') props.display = 'block';
            if (p === 'inline') props.display = 'inline';
            if (p === 'absolute') props.position = 'absolute';
            if (p === 'relative') props.position = 'relative';
            if (p === 'fixed') props.position = 'fixed';
            if (p === 'sticky') props.position = 'sticky';

            // ── Width ─────────────────────────────────────────────────────
            if (p === 'w-full' || p === 'w-100' || p === 'w-screen' || p === 'w-[100%]') {
                props.width = -1;
            } else if (p.startsWith('w-')) {
                const valStr = p.slice(2);
                if (valStr === 'auto' || valStr === 'fit' || valStr === 'fit-content') {
                    props.width = 0;
                } else {
                    const arb = parseArbitrary(valStr);
                    if (arb !== null) {
                        props.width = arb;
                    } else {
                        const val = parseInt(valStr);
                        if (!isNaN(val)) props.width = val * 4;
                    }
                }
            }

            // ── Height ────────────────────────────────────────────────────
            if (p === 'h-full' || p === 'h-100' || p === 'h-screen' || p === 'h-[100%]') {
                props.height = -1;
            } else if (p.startsWith('h-')) {
                const valStr = p.slice(2);
                if (valStr === 'auto' || valStr === 'fit' || valStr === 'fit-content') {
                    props.height = 0;
                } else {
                    const arb = parseArbitrary(valStr);
                    if (arb !== null) {
                        props.height = arb;
                    } else {
                        const val = parseInt(valStr);
                        if (!isNaN(val)) props.height = val * 4;
                    }
                }
            }

            // ── Max / Min Width & Height ──────────────────────────────────
            if (p.startsWith('max-w-')) {
                const valStr = p.slice(6);
                const special = { xs:160, sm:192, md:224, lg:256, xl:320, '2xl':384, '3xl':448, '4xl':512, '5xl':640, '6xl':768, '7xl':896, full:-1, screen:-1, none:0 };
                if (special[valStr] !== undefined) props.maxWidth = special[valStr];
                else { const arb = parseArbitrary(valStr); if (arb !== null) props.maxWidth = arb; }
            }
            if (p.startsWith('min-w-')) {
                const valStr = p.slice(6);
                if (valStr === 'full') props.minWidth = -1;
                else if (valStr === '0') props.minWidth = 0;
                else { const arb = parseArbitrary(valStr); if (arb !== null) props.minWidth = arb; }
            }
            if (p.startsWith('max-h-')) {
                const valStr = p.slice(6);
                if (valStr === 'full' || valStr === 'screen') props.maxHeight = -1;
                else if (valStr === 'none') props.maxHeight = 0;
                else { const arb = parseArbitrary(valStr); if (arb !== null) props.maxHeight = arb; }
            }
            if (p.startsWith('min-h-')) {
                const valStr = p.slice(6);
                if (valStr === 'full' || valStr === 'screen') props.minHeight = -1;
                else if (valStr === '0') props.minHeight = 0;
                else { const arb = parseArbitrary(valStr); if (arb !== null) props.minHeight = arb; }
            }

            // ── Flex ──────────────────────────────────────────────────────
            if (p === 'flex-1' || p === 'flex-auto') props.flex = 1;
            if (p === 'flex-none') props.flex = 0;
            if (p === 'flex-wrap') props.flexWrap = 'wrap';
            if (p === 'flex-nowrap') props.flexWrap = 'nowrap';
            if (p === 'flex-wrap-reverse') props.flexWrap = 'wrap-reverse';
            if (p === 'grow' || p === 'flex-grow') props.grow = 1;
            if (p === 'grow-0' || p === 'flex-grow-0') props.grow = 0;
            if (p === 'shrink' || p === 'flex-shrink') props.shrink = 1;
            if (p === 'shrink-0' || p === 'flex-shrink-0') props.shrink = 0;
            if (p.startsWith('basis-')) {
                const valStr = p.slice(6);
                if (valStr === 'full') props.basis = -1;
                else if (valStr === 'auto') props.basis = 0;
                else { const arb = parseArbitrary(valStr); if (arb !== null) props.basis = arb; }
            }
            // flex-N (numeric) — e.g. flex-2, flex-3
            if (/^flex-\d+$/.test(p)) {
                const v = parseInt(p.slice(5));
                if (!isNaN(v)) props.flex = v;
            }

            // ── Grid ──────────────────────────────────────────────────────
            if (p.startsWith('grid-cols-')) {
                const n = parseInt(p.slice(10));
                if (!isNaN(n)) props.gridCols = n;
            }
            if (p.startsWith('grid-rows-')) {
                const n = parseInt(p.slice(10));
                if (!isNaN(n)) props.gridRows = n;
            }
            if (p.startsWith('col-span-')) {
                const n = parseInt(p.slice(9));
                if (!isNaN(n)) props.colSpan = n;
            }
            if (p.startsWith('row-span-')) {
                const n = parseInt(p.slice(9));
                if (!isNaN(n)) props.rowSpan = n;
            }

            // ── Alignment ─────────────────────────────────────────────────
            if (p === 'items-start') props.items = 'start';
            if (p === 'items-center') props.items = 'center';
            if (p === 'items-end') props.items = 'end';
            if (p === 'items-stretch') props.items = 'stretch';
            if (p === 'items-baseline') props.items = 'baseline';

            if (p === 'justify-start') props.justify = 'start';
            if (p === 'justify-center') props.justify = 'center';
            if (p === 'justify-end') props.justify = 'end';
            if (p === 'justify-between') props.justify = 'between';
            if (p === 'justify-around') props.justify = 'around';
            if (p === 'justify-evenly') props.justify = 'evenly';
            if (p === 'justify-stretch') props.justify = 'stretch';

            if (p === 'self-auto') props.selfAlign = 'auto';
            if (p === 'self-start') props.selfAlign = 'start';
            if (p === 'self-center') props.selfAlign = 'center';
            if (p === 'self-end') props.selfAlign = 'end';
            if (p === 'self-stretch') props.selfAlign = 'stretch';
            if (p === 'self-baseline') props.selfAlign = 'baseline';

            if (p === 'place-items-center') { props.items = 'center'; props.justify = 'center'; }
            if (p === 'place-items-start') { props.items = 'start'; props.justify = 'start'; }
            if (p === 'place-items-end') { props.items = 'end'; props.justify = 'end'; }
            if (p === 'place-items-stretch') { props.items = 'stretch'; }

            // ── Text Alignment ────────────────────────────────────────────
            if (p === 'text-left' || p === 'text-start') props.textAlign = 'left';
            if (p === 'text-center') props.textAlign = 'center';
            if (p === 'text-right' || p === 'text-end') props.textAlign = 'right';
            if (p === 'text-justify') props.textAlign = 'justify';

            // ── Background Color ──────────────────────────────────────────
            if (p.startsWith('bg-')) {
                const bgVal = p.substring(3);
                if (bgVal === 'transparent') props.bg = 'transparent';
                else if (bgVal === 'white') props.bg = 'white';
                else if (bgVal === 'black') props.bg = 'black';
                else if (bgVal === 'current' || bgVal === 'inherit') { /* skip */ }
                else props.bg = bgVal;
                if (bgVal.startsWith('gradient-')) props.gradient = bgVal;
            }

            // ── Opacity ───────────────────────────────────────────────────
            if (p.startsWith('opacity-')) {
                const valStr = p.slice(8);
                const v = parseInt(valStr);
                if (!isNaN(v)) props.opacity = v; // 0–100
            }

            // ── Text size & color ─────────────────────────────────────────
            if (p.startsWith('text-')) {
                const suffix = p.substring(5);
                const sizeMap = {
                    'xs': 10, 'sm': 12, 'base': 14, 'lg': 16, 'xl': 18,
                    '2xl': 20, '3xl': 22, '4xl': 24, '5xl': 28, '6xl': 32,
                    '7xl': 40, '8xl': 48, '9xl': 64,
                };
                if (sizeMap[suffix] !== undefined) {
                    props.size = sizeMap[suffix];
                } else if (suffix.startsWith('[') && suffix.endsWith(']')) {
                    const arb = parseArbitrary(suffix);
                    if (arb !== null) props.size = arb;
                } else if (!['left','center','right','justify','start','end'].includes(suffix)) {
                    props.color = suffix;
                }
            }

            // ── Font weight ───────────────────────────────────────────────
            if (p === 'font-thin')        props.fontWeight = 100;
            if (p === 'font-extralight')  props.fontWeight = 200;
            if (p === 'font-light')       props.fontWeight = 300;
            if (p === 'font-normal')      props.fontWeight = 400;
            if (p === 'font-medium')      props.fontWeight = 500;
            if (p === 'font-semibold')    props.fontWeight = 600;
            if (p === 'font-bold' || p === 'fw-bold' || p === 'bold') props.bold = true;
            if (p === 'font-extrabold')   props.fontWeight = 800;
            if (p === 'font-black')       props.fontWeight = 900;

            // ── Font style ────────────────────────────────────────────────
            if (p === 'italic') props.italic = true;
            if (p === 'not-italic') props.italic = false;

            // ── Text decoration ───────────────────────────────────────────
            if (p === 'underline') props.textDecoration = 'underline';
            if (p === 'overline') props.textDecoration = 'overline';
            if (p === 'line-through') props.textDecoration = 'line-through';
            if (p === 'no-underline') props.textDecoration = 'none';

            // ── Text transform ────────────────────────────────────────────
            if (p === 'uppercase') props.textTransform = 'uppercase';
            if (p === 'lowercase') props.textTransform = 'lowercase';
            if (p === 'capitalize') props.textTransform = 'capitalize';
            if (p === 'normal-case') props.textTransform = 'none';

            // ── Letter spacing (tracking) ─────────────────────────────────
            if (p.startsWith('tracking-')) {
                const val = p.slice(9);
                const spacingMap = {
                    'tighter': -1, 'tight': -0.5, 'normal': 0,
                    'wide': 1, 'wider': 2, 'widest': 4,
                };
                if (spacingMap[val] !== undefined) props.letterSpacing = spacingMap[val];
                else { const v = parseFloat(val); if (!isNaN(v)) props.letterSpacing = v; }
            }

            // ── Line height (leading) ─────────────────────────────────────
            if (p.startsWith('leading-')) {
                const val = p.slice(8);
                const lhMap = {
                    'none': 1, 'tight': 1.25, 'snug': 1.375,
                    'normal': 1.5, 'relaxed': 1.625, 'loose': 2,
                };
                if (lhMap[val] !== undefined) props.lineHeight = lhMap[val];
                else { const v = parseInt(val); if (!isNaN(v)) props.lineHeight = v * 4; }
            }

            // ── Line clamp / Truncate ─────────────────────────────────────
            if (p.startsWith('line-clamp-')) {
                const n = parseInt(p.slice(11));
                if (!isNaN(n)) props.lineClamp = n;
            }
            if (p === 'truncate') props.lineClamp = 1;

            // ── Border radius ─────────────────────────────────────────────
            if (p === 'rounded') {
                props.radius = 4;
            } else if (p.startsWith('rounded-')) {
                const r = p.slice(8);
                const radiusMap = {
                    'none': 0, 'sm': 2, 'md': 6, 'lg': 8,
                    'xl': 12, '2xl': 16, '3xl': 24, 'full': 99,
                };
                if (radiusMap[r] !== undefined) props.radius = radiusMap[r];
                else {
                    const arb = parseArbitrary(r);
                    if (arb !== null) props.radius = Math.round(arb / 4); // convert back from TW units
                    else {
                        const v = parseInt(r);
                        if (!isNaN(v)) props.radius = v;
                        else props.radius = 8;
                    }
                }
            }

            // ── Border ────────────────────────────────────────────────────
            if (p === 'border') props.border = true;
            if (p === 'border-0') props.border = false;
            if (p === 'border-2') { props.border = true; props.borderWidth = 2; }
            if (p === 'border-4') { props.border = true; props.borderWidth = 4; }
            if (p === 'border-8') { props.border = true; props.borderWidth = 8; }
            if (p === 'boarder' || p.startsWith('boarder-')) props.border = true;
            if (p.startsWith('border-') && !['border-t','border-b','border-l','border-r','border-0','border-2','border-4','border-8'].some(x => p.startsWith(x))) {
                const val = p.slice(7);
                if (val && val !== '0') {
                    props.border = true;
                    if (isNaN(parseInt(val))) props.borderColor = val; // color class
                }
            }
            if (p.startsWith('border-t') || p.startsWith('border-b') || p.startsWith('border-l') || p.startsWith('border-r')) props.border = true;

            // ── Shadow / Elevation ────────────────────────────────────────
            if (p === 'shadow')       props.elevation = 4;
            if (p === 'shadow-sm')    props.elevation = 2;
            if (p === 'shadow-md')    props.elevation = 6;
            if (p === 'shadow-lg')    props.elevation = 8;
            if (p === 'shadow-xl')    props.elevation = 12;
            if (p === 'shadow-2xl')   props.elevation = 16;
            if (p === 'shadow-none')  props.elevation = 0;
            if (p === 'shadow-inner') props.elevation = 0;
            if (p.startsWith('elevation-')) {
                const v = parseInt(p.slice(10));
                if (!isNaN(v)) props.elevation = v;
            }

            // ── Z-index ───────────────────────────────────────────────────
            if (p.startsWith('z-')) {
                const val = p.slice(2);
                if (val === 'auto') props.zIndex = 0;
                else { const v = parseInt(val); if (!isNaN(v)) props.zIndex = v; }
            }

            // ── Overflow ──────────────────────────────────────────────────
            if (p === 'overflow-hidden')          props.overflow = 'hidden';
            if (p === 'overflow-visible')         props.overflow = 'visible';
            if (p === 'overflow-auto')            props.overflow = 'auto';
            if (p === 'overflow-scroll')          props.overflow = 'scroll';
            if (p === 'scroll-x' || p === 'overflow-x-scroll')  props.scrollX = true;
            if (p === 'scroll-y' || p === 'overflow-y-scroll' || p === 'overflow-y-auto' || p === 'scrollable') props.scrollable = true;
            if (p === 'overflow-x-hidden')        props.overflowX = 'hidden';
            if (p === 'overflow-y-hidden')        props.overflowY = 'hidden';
            if (p === 'overflow-x-auto')          props.scrollX = true;

            // ── Padding ───────────────────────────────────────────────────
            if (p.startsWith('p-') && !p.startsWith('px-') && !p.startsWith('py-') && !p.startsWith('pt-') && !p.startsWith('pb-') && !p.startsWith('pl-') && !p.startsWith('pr-')) {
                props.p = parseSpVal(p.slice(2));
            }
            if (p.startsWith('px-')) { const v = parseSpVal(p.slice(3)); props.pl = props.pr = v; }
            if (p.startsWith('py-')) { const v = parseSpVal(p.slice(3)); props.pt = props.pb = v; }
            if (p.startsWith('pt-')) props.pt = parseSpVal(p.slice(3));
            if (p.startsWith('pb-')) props.pb = parseSpVal(p.slice(3));
            if (p.startsWith('pl-')) props.pl = parseSpVal(p.slice(3));
            if (p.startsWith('pr-')) props.pr = parseSpVal(p.slice(3));

            // Space between children
            if (p.startsWith('space-x-')) { props.spaceX = parseSpVal(p.slice(8)); }
            if (p.startsWith('space-y-')) { props.spaceY = parseSpVal(p.slice(8)); }

            // ── Margin ────────────────────────────────────────────────────
            if (p.startsWith('m-') && !p.startsWith('mt-') && !p.startsWith('mb-') && !p.startsWith('ml-') && !p.startsWith('mr-') && !p.startsWith('mx-') && !p.startsWith('my-')) {
                props.m = parseSpVal(p.slice(2));
            }
            if (p === 'mx-auto') { props.ml = 'auto'; props.mr = 'auto'; }
            else if (p.startsWith('mx-')) { const v = parseSpVal(p.slice(3)); props.ml = props.mr = v; }
            if (p === 'my-auto') { props.mt = 'auto'; props.mb = 'auto'; }
            else if (p.startsWith('my-')) { const v = parseSpVal(p.slice(3)); props.mt = props.mb = v; }
            if (p === 'm-auto') props.m = 'auto';
            if (p.startsWith('mt-')) props.mt = parseSpVal(p.slice(3));
            if (p.startsWith('mb-')) props.mb = parseSpVal(p.slice(3));
            if (p.startsWith('ml-')) props.ml = parseSpVal(p.slice(3));
            if (p.startsWith('mr-')) props.mr = parseSpVal(p.slice(3));

            // ── Gap ───────────────────────────────────────────────────────
            if (p.startsWith('gap-') && !p.startsWith('gap-x-') && !p.startsWith('gap-y-')) {
                props.gap = parseSpVal(p.slice(4));
            }
            if (p.startsWith('gap-x-')) props.gapX = parseSpVal(p.slice(6));
            if (p.startsWith('gap-y-')) props.gapY = parseSpVal(p.slice(6));

            // ── Icon ──────────────────────────────────────────────────────
            if (p.startsWith('icon-')) {
                if (p.startsWith('icon-size-')) {
                    const sizePart = p.substring(10).replace('[','').replace(']','').replace('px','');
                    const sizeVal = parseInt(sizePart);
                    if (!isNaN(sizeVal)) props.iconSize = sizeVal;
                } else if (p.startsWith('icon-right-')) {
                    props.iconColorRight = p.substring(11);
                } else if (p.startsWith('icon-color-')) {
                    props.iconColor = p.substring(11);
                } else {
                    props.iconColor = p.substring(5);
                }
            }

            // ── Aspect Ratio ──────────────────────────────────────────────
            if (p === 'aspect-square') props.aspectRatio = '1:1';
            if (p === 'aspect-video')  props.aspectRatio = '16:9';
            if (p.startsWith('aspect-[')) {
                const val = p.slice(8, -1);
                if (val.includes('/')) props.aspectRatio = val.replace('/', ':');
            }

            // ── Cursor / Interactivity ────────────────────────────────────
            if (p === 'cursor-pointer' || p === 'cursor-hand') props.clickable = true;
            if (p === 'cursor-default' || p === 'cursor-not-allowed') props.clickable = false;
            if (p === 'select-none') props.selectable = false;
            if (p === 'select-text' || p === 'select-all') props.selectable = true;
            if (p === 'pointer-events-none') props.pointerEvents = 'none';
            if (p === 'pointer-events-auto') props.pointerEvents = 'auto';

            // ── Object fit (images) ───────────────────────────────────────
            if (p === 'object-cover')    props.objectFit = 'cover';
            if (p === 'object-contain')  props.objectFit = 'contain';
            if (p === 'object-fill')     props.objectFit = 'fill';
            if (p === 'object-none')     props.objectFit = 'none';
            if (p === 'object-center')   props.objectPosition = 'center';
            if (p === 'object-top')      props.objectPosition = 'top';
            if (p === 'object-bottom')   props.objectPosition = 'bottom';

            // ── Backdrop / Filter ─────────────────────────────────────────
            if (p.startsWith('blur-')) {
                const v = parseInt(p.slice(5));
                if (!isNaN(v)) props.blur = v;
            }
            if (p === 'blur') props.blur = 8;
            if (p === 'blur-none') props.blur = 0;

            // ── Whitespace ────────────────────────────────────────────────
            if (p === 'whitespace-nowrap') props.nowrap = true;
            if (p === 'whitespace-normal') props.nowrap = false;
            if (p === 'whitespace-pre')    props.preformatted = true;
        });

        return props;
    },

    resolveColorToHex(name) {
        if (!name) return '';
        const str = String(name).trim().toLowerCase();
        if (str.startsWith('#')) return str;
        
        const tailwindColors = {
            blue: '#3b82f6',
            red: '#ef4444',
            green: '#10b981',
            emerald: '#10b981',
            orange: '#f97316',
            yellow: '#f59e0b',
            amber: '#d97706',
            lime: '#84cc16',
            teal: '#14b8a6',
            cyan: '#06b6d4',
            sky: '#0ea5e9',
            indigo: '#6366f1',
            violet: '#8b5cf6',
            purple: '#a855f7',
            fuchsia: '#d946ef',
            pink: '#ec4899',
            rose: '#f43f5e',
            gray: '#9ca3af',
            slate: '#64748b',
            zinc: '#71717a',
            neutral: '#737373',
            stone: '#78716c',
            black: '#000000',
            white: '#ffffff',
            transparent: 'transparent',
        };

        const parts = str.split('-');
        const base = parts[0];
        if (tailwindColors[base]) return tailwindColors[base];
        return str;
    },

    invertColor(name) {
        if (!name) return name;
        const str = String(name).trim().toLowerCase();
        if (str === 'white') return 'black';
        if (str === 'black') return 'white';
        if (str === 'transparent') return 'transparent';

        const inverseMap = {
            'blue-50': 'blue-950', 'blue-100': 'blue-900', 'blue-200': 'blue-800',
            'blue-300': 'blue-700', 'blue-400': 'blue-600', 'blue-500': 'blue-500',
            'blue-600': 'blue-400', 'blue-700': 'blue-300', 'blue-800': 'blue-200',
            'blue-900': 'blue-100', 'blue-950': 'blue-50',
            'gray-50': 'gray-950', 'gray-100': 'gray-900', 'gray-200': 'gray-800',
            'gray-300': 'gray-700', 'gray-400': 'gray-600', 'gray-500': 'gray-500',
            'gray-600': 'gray-400', 'gray-700': 'gray-300', 'gray-800': 'gray-200',
            'gray-900': 'gray-100', 'gray-950': 'gray-50',
        };

        if (inverseMap[str]) return inverseMap[str];

        const parts = str.split('-');
        const shade = parseInt(parts[parts.length - 1]);
        if (!isNaN(shade)) {
            const inverseShade = 1000 - shade;
            parts[parts.length - 1] = String(inverseShade);
            return parts.join('-');
        }
        return str;
    },

    applyInvert(props) {
        if (!props || !props.invert) return props;
        const result = Object.assign({}, props);
        if (result.bg)    result.bg    = ub.invertColor(result.bg);
        if (result.color) result.color = ub.invertColor(result.color);
        if (result.borderColor) result.borderColor = ub.invertColor(result.borderColor);
        return result;
    },

    packAnimation(anim) {
        if (!anim) return 0;
        if (typeof anim === 'string') {
            const a = anim.toLowerCase();
            if (a === 'fade' || a === 'fadein' || a === 'fade-in') return 0x10;
            if (a === 'slide' || a === 'slideup' || a === 'slide-up') return 0x20;
            if (a === 'scale' || a === 'zoom' || a === 'zoomin' || a === 'zoom-in') return 0x30;
            if (a === 'bounce') return 0x40;
            if (a === 'pulse') return 0x50;
            if (a === 'spin') return 0x60;
            if (a === 'ping') return 0x70;
            if (a === 'slidedown' || a === 'slide-down') return 0x21;
            if (a === 'slideleft' || a === 'slide-left') return 0x22;
            if (a === 'slideright' || a === 'slide-right') return 0x23;
            return 0x10;
        }
        if (typeof anim === 'object') {
            return ub.packAnimation(anim.type || anim.name || '');
        }
        return 0;
    }
};

module.exports = ub;
