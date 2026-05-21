'use strict';

const http  = require('http');
const fs    = require('fs');
const path  = require('path');
const { EventEmitter } = require('events');
const net = require('net');
const dgram = require('dgram');


class DolphinServer extends EventEmitter {
    constructor(options) {
        super();
        this.host = options.host || '0.0.0.0';
        this.port = options.port || 9091;
        this.devices = new Map();
        this.server = net.createServer((socket) => {
            const id = Math.random().toString(36).substring(7);
            const addr = socket.remoteAddress;
            const device = { id, addr, status: 'CONNECTED', socket };
            this.devices.set(id, device);
            
            this.emit('deviceConnected', { id, addr });

            socket.on('data', (data) => {
                if (data.length >= 5) {
                    const cmd = data[0];
                    const payLen = data.readUInt32LE(1);
                    const payload = data.slice(5, 5 + payLen);

                    if (cmd === 0x06 /* ACK */) {
                        this.emit('ack', id, payload.toString());
                    } else if (cmd === 0x07 /* ACTION */) {
                        const actionLen = payload[0];
                        const action = payload.slice(1, 1 + actionLen).toString();
                        const value = payload.slice(1 + actionLen).toString();
                        this.emit('deviceAction', { id, action, value });
                    } else if (cmd === 0x05 /* PONG */) {
                        // ignore
                    }
                }
            });

            socket.on('error', () => {});
            socket.on('close', () => {
                this.devices.delete(id);
                this.emit('deviceDisconnected', id);
            });
        });
        
        // ping heartbeat to prevent closing
        setInterval(() => {
            const pingMsg = Buffer.from([0x04, 0, 0, 0, 0]);
            for (const dev of this.devices.values()) {
                try { dev.socket.write(pingMsg); } catch(e) {}
            }
        }, 8000);
    }
    
    start() {
        this.server.listen(this.port, this.host, () => {
            const localIP = this.host === '0.0.0.0' ? 'Local IP' : this.host;
            console.log(`✅ TCP Server listening on ${this.host}:${this.port}`);
        });
    }
    
    sendToDevice(id, data, opcode) {
        const device = this.devices.get(id);
        if (device) {
            const header = Buffer.alloc(5);
            header.writeUInt8(opcode, 0);
            header.writeUInt32LE(data ? data.length : 0, 1);
            const payload = data ? Buffer.concat([header, data]) : header;
            device.socket.write(payload);
        }
    }

    /**
     * Targeted patch for a single component
     */
    patchComponent(deviceId, index, titanBinary) {
        const payload = Buffer.alloc(2 + 16);
        payload.writeUInt16LE(index, 0);
        Buffer.from(titanBinary).copy(payload, 2);
        this.sendToDevice(deviceId, payload, 0x03 /* PATCH_COMPONENT */);
    }

    /**
     * Broadcast state update to a device
     */
    patchState(deviceId, key, value) {
        const keyBuf = Buffer.from(key, 'utf8');
        const valStr = typeof value === 'object' ? JSON.stringify(value) : String(value);
        const valBuf = Buffer.from(valStr, 'utf8');
        const payload = Buffer.alloc(1 + keyBuf.length + valBuf.length);
        
        payload[0] = keyBuf.length;
        keyBuf.copy(payload, 1);
        valBuf.copy(payload, 1 + keyBuf.length);
        
        this.sendToDevice(deviceId, payload, 0x08 /* PATCH_STATE */);
    }

    /**
     * Patch a single screen for all devices or specific device
     */
    patchScreen(deviceId, name, screen) {
        const nameBuf = Buffer.from(name, 'utf8');
        const binary = screen.binary; // 16-byte components
        const rawData = screen.rawData || Buffer.alloc(0);
        
        // Protocol for PATCH_SCREEN (0x02):
        // [1 byte nameLen] [N bytes name] [4 bytes compCount] [4 bytes rawDataLen] [M bytes components] [K bytes rawData]
        const compCount = (binary.length / 16) | 0;
        const payload = Buffer.alloc(1 + nameBuf.length + 4 + 4 + binary.length + rawData.length);
        
        payload[0] = nameBuf.length;
        nameBuf.copy(payload, 1);
        payload.writeUInt32LE(compCount, 1 + nameBuf.length);
        payload.writeUInt32LE(rawData.length, 1 + nameBuf.length + 4);
        binary.copy(payload, 1 + nameBuf.length + 8);
        rawData.copy(payload, 1 + nameBuf.length + 8 + binary.length);
        
        if (deviceId) {
            this.sendToDevice(deviceId, payload, 0x02 /* PATCH_SCREEN */);
        } else {
            this.broadcast(payload, 0x02 /* PATCH_SCREEN */);
        }
    }
    
    broadcast(data, opcode) {
        let sent = 0;
        const header = Buffer.alloc(5);
        header.writeUInt8(opcode, 0);
        header.writeUInt32LE(data ? data.length : 0, 1);
        const payload = data ? Buffer.concat([header, data]) : header;
        
        for (const dev of this.devices.values()) {
            try { 
                dev.socket.write(payload); 
                sent++;
            } catch(e) {}
        }
        return sent;
    }
    
    getConnectedDevices() {
        return Array.from(this.devices.values()).map(d => ({ id: d.id, addr: d.addr, status: d.status }));
    }

    /**
     * Send a navigation command to a device
     */
    navigateToScreen(deviceId, screenName) {
        const payload = Buffer.from(screenName, 'utf8');
        this.sendToDevice(deviceId, payload, 0x0A /* NAVIGATE_TO */);
    }

    /**
     * Send an open drawer command to a device with specific drawer name
     */
    openDrawer(deviceId, drawerName = 'MainDrawer') {
        const payload = Buffer.from(drawerName, 'utf8');
        console.log(`📡 Sending OPEN_DRAWER (0x0C) to device ${deviceId}...`);
        this.sendToDevice(deviceId, payload, 0x0C /* OPEN_DRAWER */);
        
        // Alternative method for some versions: Send as a string action
        const actionPayload = Buffer.from(`DRAWER:${drawerName}`, 'utf8');
        this.sendToDevice(deviceId, actionPayload, 0x07 /* COMMAND */);
    }
}

class DevServer extends EventEmitter {
    constructor(options = {}) {
        super();
        this.host = options.host || '0.0.0.0';
        this.port = options.port || 9091;
        this.httpPort = options.httpPort || 9090;
        this.watchDir = options.watchDir || process.cwd();
        
        this.server = new DolphinServer({ host: this.host, port: this.port });
        this.httpServer = null;
        
        this._bundle = null;
        this._patchCount = 0;
        this._ackCount = 0;
        this._startTime = Date.now();
        
        this._sseClients = new Set();
        this.deviceScreens = {}; // Tracks currently active screen for each connected device
    }

    async start() {
        this.server.start();
        this._startUDPDiscovery();
        
        // Device events from module
        this.server.on('deviceConnected', (device) => {
            console.log(`✅ Device ${device.id} connected (${device.addr})`);
            if (this._bundle) {
                this.server.sendToDevice(device.id, this._bundle, 0x01); // FULL_RELOAD
            }
            this._notify();
        });

        this.server.on('deviceDisconnected', (id) => {
            console.log(`Log: Device ${id} disconnected`);
            delete this.deviceScreens[id];
            this._notify();
        });

        this.server.on('deviceAction', ({ id, action, value }) => {
            if (action.startsWith('nav:')) {
                const screenName = action.substring(4);
                this.deviceScreens[id] = screenName;
                console.log(`📌 Device ${id} navigated to screen: ${screenName}`);
            }
        });

        this.server.on('ack', (id, msg) => {
            this._ackCount++;
            console.log(`⚡ ACK from ${id}: ${msg}`);
            this._notify();
        });

        this._startHTTP();
        this._watchFiles();
        
        const localIP = this._getLocalIP();
        console.log('🌊 DOLPHIN DEV SERVER');
        console.log('─────────────────────────────');
        console.log(`TCP:    ${localIP}:${this.port}  (Enter this in Mobile App)`);
        console.log(`HTTP:   http://${localIP}:${this.httpPort} (Dashboard)`);
        console.log(`UDP:    Auto-Discovery on port 9092 (devices find you automatically)`);
        
        this.emit('ready');
    }

    _startUDPDiscovery() {
        const DISCOVERY_PORT = 9092;
        const udpServer = dgram.createSocket('udp4');

        udpServer.on('error', (err) => {
            console.error(`⚠️  UDP Discovery error: ${err.message}`);
            udpServer.close();
        });

        udpServer.on('message', (msg, rinfo) => {
            const text = msg.toString().trim();
            if (text === 'DOLPHIN_DISCOVER') {
                const localIP = this._getLocalIP();
                const reply = Buffer.from(`DOLPHIN_OFFER:ip=${localIP};tcpPort=${this.port};httpPort=${this.httpPort}`);
                udpServer.send(reply, rinfo.port, rinfo.address, (err) => {
                    if (!err) {
                        console.log(`📡 UDP Discovery: Responded to ${rinfo.address} → ip=${localIP};tcpPort=${this.port};httpPort=${this.httpPort}`);
                    }
                });
            }
        });

        udpServer.bind(DISCOVERY_PORT, '0.0.0.0', () => {
            udpServer.setBroadcast(true);
            console.log(`✅ UDP Auto-Discovery listening on port ${DISCOVERY_PORT}`);
        });

        this._udpServer = udpServer;
    }


    _startHTTP() {
        this.httpServer = http.createServer((req, res) => {
            console.log(`   🌐 HTTP: ${req.method} ${req.url}`);
            const url = req.url.split('?')[0];
            
            if (url === '/' || url === '/dashboard') {
                res.writeHead(200, { 'Content-Type': 'text/html' });
                res.end(this._renderDashboard());
            } else if (url === '/web') {
                const webPath = path.join(this.watchDir, 'web-renderer.html');
                console.log(`   🌐 /web looking for: ${webPath}`);
                console.log(`   🌐 Exists? ${fs.existsSync(webPath)}`);
                if (fs.existsSync(webPath)) {
                    res.writeHead(200, { 
                        'Content-Type': 'text/html',
                        'Cache-Control': 'no-cache, no-store, must-revalidate',
                        'Pragma': 'no-cache',
                        'Expires': '0'
                    });
                    const readStream = fs.createReadStream(webPath);
                    readStream.on('error', (err) => {
                        console.error(`   ❌ Error reading web-renderer.html: ${err.message}`);
                        res.writeHead(500);
                        res.end('Server error reading file');
                    });
                    readStream.pipe(res);
                } else {
                    res.writeHead(404);
                    res.end('Web renderer not found');
                }
            } else if (url === '/status') {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                res.end(JSON.stringify(this._getStatus()));
            } else if (url === '/events') {
                res.writeHead(200, {
                    'Content-Type': 'text/event-stream',
                    'Cache-Control': 'no-cache',
                    'Connection': 'keep-alive',
                    'Access-Control-Allow-Origin': '*',
                    'X-Accel-Buffering': 'no'
                });
                this._sseClients.add(res);
                res.write(`data: ${JSON.stringify(this._getStatus())}\n\n`);
                
                const keepAlive = setInterval(() => {
                    try { res.write(`: ping\n\n`); } catch(e) { 
                        clearInterval(keepAlive);
                        this._sseClients.delete(res);
                    }
                }, 20000);
                
                req.on('close', () => {
                    clearInterval(keepAlive);
                    this._sseClients.delete(res);
                });
            } else if (url === '/simulator') {
                const simPath = path.join(this.watchDir, 'simulator.html');
                if (fs.existsSync(simPath)) {
                    res.writeHead(200, { 'Content-Type': 'text/html' });
                    fs.createReadStream(simPath).pipe(res);
                } else {
                    const fallbackSimPath = path.join(__dirname, 'simulator.html');
                    if (fs.existsSync(fallbackSimPath)) {
                        res.writeHead(200, { 'Content-Type': 'text/html' });
                        fs.createReadStream(fallbackSimPath).pipe(res);
                    } else {
                        res.writeHead(404);
                        res.end('Simulator not found');
                    }
                }
            } else if (url === '/bundle') {
                if (this._bundle) {
                    res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
                    res.end(this._bundle);
                } else {
                    res.writeHead(404);
                    res.end('No bundle yet');
                }
            } else if (url.startsWith('/dist/')) {
                const filePath = path.join(this.watchDir, url);
                if (fs.existsSync(filePath)) {
                    const ext = path.extname(filePath);
                    const ct = ext === '.apk' ? 'application/vnd.android.package-archive' : 'application/octet-stream';
                    res.writeHead(200, { 'Content-Type': ct });
                    fs.createReadStream(filePath).pipe(res);
                } else {
                    res.writeHead(404);
                    res.end('Not found');
                }
            } else if (url === '/inspect') {
                res.writeHead(200, { 'Content-Type': 'text/html' });
                res.end(this._renderInspector());
            } else if (url === '/inspect/json') {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                if (!this._bundle) {
                    res.end(JSON.stringify({ error: 'No bundle loaded' }));
                } else {
                    const bytes = this._bundle;
                    const scrCount = bytes.readUInt16LE(8);
                    const compCount = bytes.readUInt16LE(10);
                    let cursor = 20;
                    for (let i = 0; i < scrCount; i++) {
                        const nameLen = bytes[cursor++];
                        cursor += nameLen;
                        cursor += 2;
                        cursor += 2;
                        const dataLen = bytes.readUInt32LE(cursor);
                        cursor += 4;
                        cursor += dataLen;
                    }
                    const comps = [];
                    for (let i = 0; i < compCount; i++) {
                        if (cursor + 16 > bytes.length - 4) break;
                        const bin = bytes.slice(cursor, cursor + 16);
                        comps.push(this._decodeBinary(bin, i));
                        cursor += 16;
                    }
                    res.end(JSON.stringify(comps, null, 2));
                }
            } else if (url === '/debug/screens') {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                if (!this._bundle) {
                    res.end(JSON.stringify({ error: 'No bundle loaded' }));
                } else {
                    const bytes = this._bundle;
                    const scrCount = bytes.readUInt16LE(8);
                    let cursor = 20;
                    const screens = [];
                    for (let i = 0; i < scrCount; i++) {
                        const nameLen = bytes[cursor++];
                        const name = bytes.slice(cursor, cursor + nameLen).toString('utf8');
                        cursor += nameLen;
                        const offset = bytes.readUInt16LE(cursor);
                        cursor += 2;
                        const count = bytes.readUInt16LE(cursor);
                        cursor += 2;
                        const dataLen = bytes.readUInt32LE(cursor);
                        cursor += 4;
                        cursor += dataLen;
                        screens.push({ name, offset, count, dataLen });
                    }
                    res.end(JSON.stringify(screens, null, 2));
                }
            } else {
                res.writeHead(404);
                res.end('404');
            }
        });

        this.httpServer.on('error', err => {
            console.error(`❌ HTTP error: ${err.message}`);
        });

        this.httpServer.listen(this.httpPort, this.host, () => {
            console.log(`✅ HTTP listening on ${this.host}:${this.httpPort}`);
        });
    }

    _renderDashboard() {
        const s = this._getStatus();
        const localIP = this._getLocalIP();
        const distDir = path.join(this.watchDir, 'dist');
        const files = fs.existsSync(distDir) ? fs.readdirSync(distDir) : [];
        const apk = files.find(f => f.endsWith('.apk'));
        const dolp = files.find(f => f.endsWith('.dolp'));

        return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>Dolphin Dev Console</title>
    <style>
        :root {
            --bg: #030712;
            --card-bg: rgba(30, 41, 59, 0.7);
            --primary: #00d2ff;
            --secondary: #9333ea;
            --success: #10b981;
            --text: #f8fafc;
            --text-dim: #94a3b8;
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { 
            font-family: 'Inter', -apple-system, sans-serif; 
            background: var(--bg);
            background-image: 
                radial-gradient(at 0% 0%, rgba(0, 210, 255, 0.15) 0px, transparent 50%),
                radial-gradient(at 100% 100%, rgba(147, 51, 234, 0.15) 0px, transparent 50%);
            color: var(--text); 
            min-height: 100vh;
            padding: 24px;
            -webkit-font-smoothing: antialiased;
        }
        .container { max-width: 600px; margin: 0 auto; }
        
        .glass {
            background: var(--card-bg);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            border: 1px solid rgba(255, 255, 255, 0.1);
            border-radius: 20px;
            padding: 24px;
            margin-bottom: 24px;
            box-shadow: 0 10px 30px -10px rgba(0,0,0,0.5);
        }

        .header {
            display: flex;
            align-items: center;
            justify-content: space-between;
        }
        .header h1 { 
            font-size: 2rem; 
            font-weight: 800; 
            background: linear-gradient(to right, #00d2ff, #3a7bd5);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }
        .header p { color: var(--text-dim); font-size: 0.9rem; margin-top: 4px; }
        .qr-box { 
            background: white; 
            padding: 6px; 
            border-radius: 12px;
            box-shadow: 0 0 20px rgba(0, 210, 255, 0.3);
        }
        
        .stats {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 12px;
        }
        .stat {
            background: rgba(255, 255, 255, 0.05);
            border-radius: 16px;
            padding: 16px 8px;
            text-align: center;
            transition: transform 0.2s;
        }
        .stat:hover { transform: translateY(-4px); }
        .stat-value { font-size: 1.8rem; font-weight: 700; font-variant-numeric: tabular-nums; }
        .stat-label { font-size: 0.7rem; color: var(--text-dim); text-transform: uppercase; letter-spacing: 1px; margin-top: 4px; }
        
        .c-primary { color: var(--primary); }
        .c-success { color: var(--success); }
        
        .pulse {
            display: inline-block;
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: var(--success);
            margin-right: 8px;
            box-shadow: 0 0 0 rgba(16, 185, 129, 0.4);
            animation: pulse 2s infinite;
        }
        @keyframes pulse {
            0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7); }
            70% { box-shadow: 0 0 0 10px rgba(16, 185, 129, 0); }
            100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
        }

        .btn-group { display: flex; gap: 12px; }
        .btn {
            flex: 1;
            padding: 14px;
            border-radius: 14px;
            text-decoration: none;
            font-weight: 600;
            text-align: center;
            transition: all 0.2s;
            font-size: 0.9rem;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
        }
        .btn-primary { 
            background: linear-gradient(135deg, #00d2ff, #3a7bd5); 
            color: white; 
            box-shadow: 0 4px 15px rgba(0, 210, 255, 0.3);
        }
        .btn-outline { 
            background: rgba(255, 255, 255, 0.05); 
            border: 1px solid rgba(255, 255, 255, 0.1);
            color: var(--text);
        }
        .btn:hover { transform: scale(1.02); filter: brightness(1.1); }

        .device-item {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 12px 0;
            border-bottom: 1px solid rgba(255, 255, 255, 0.05);
        }
        .device-item:last-child { border-bottom: none; }
        
        .badge {
            background: rgba(0, 210, 255, 0.1);
            color: var(--primary);
            padding: 2px 8px;
            border-radius: 6px;
            font-size: 0.75rem;
            font-family: monospace;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="glass header">
            <div>
                <h1>Dolphin</h1>
                <p id="uptime">Uptime: ${s.uptime}</p>
            </div>
            <div class="qr-box">
                <img src="https://api.qrserver.com/v1/create-qr-code/?size=80x80&data=http://${localIP}:${this.httpPort}" width="80" height="80">
            </div>
        </div>
        
        <div class="glass stats">
            <div class="stat">
                <div class="stat-value c-success" id="tcp">${s.tcp}</div>
                <div class="stat-label">Devices</div>
            </div>
            <div class="stat">
                <div class="stat-value c-primary" id="patch">${s.patch}</div>
                <div class="stat-label">Patches</div>
            </div>
            <div class="stat">
                <div class="stat-value" id="ack">${s.ack}</div>
                <div class="stat-label">Acks</div>
            </div>
            <div class="stat">
                <div class="stat-value" style="color:#f59e0b" id="sse">${s.sse}</div>
                <div class="stat-label">SSE</div>
            </div>
        </div>
        
        <div class="glass">
            <div style="font-size: 0.75rem; color: var(--text-dim); text-transform: uppercase; margin-bottom: 16px; letter-spacing: 1px;">Connected Devices</div>
            <div id="deviceList">
                ${s.connections.length > 0 ? s.connections.map(c => `
                    <div class="device-item">
                        <div><span class="pulse"></span><strong>${c.id}</strong></div>
                        <div class="badge">${c.addr}</div>
                    </div>
                `).join('') : '<div style="color:var(--text-dim); text-align:center; padding:10px;">Waiting for connection...</div>'}
            </div>
        </div>
        
        <div class="btn-group">
            ${apk ? `<a href="/dist/${apk}" class="btn btn-primary">📱 Download APK</a>` : ''}
            <a href="/simulator" class="btn btn-outline">🖥️ Simulator</a>
            <a href="/inspect" class="btn btn-outline">🔍 Inspector</a>
        </div>
        
        <div style="margin-top: 24px; font-size: 0.8rem; color: var(--text-dim); text-align: center;">
            TCP Server: <span class="c-primary">${localIP}:${this.port}</span> • 
            HTTP Server: <span class="c-primary">${localIP}:${this.httpPort}</span>
        </div>
    </div>
    
    <script>
        const es = new EventSource('/events');
        es.onmessage = e => {
            const d = JSON.parse(e.data);
            ['tcp', 'patch', 'ack', 'sse', 'uptime'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.textContent = id === 'uptime' ? 'Uptime: ' + d[id] : d[id];
            });
            
            // Update device list
            const list = document.getElementById('deviceList');
            if (d.connections.length === 0) {
                list.innerHTML = '<div style="color:var(--text-dim); text-align:center; padding:10px;">Waiting for connection...</div>';
            } else {
                list.innerHTML = d.connections.map(c => \`
                    <div class="device-item">
                        <div><span class="pulse"></span><strong>\${c.id}</strong></div>
                        <div class="badge">\${c.addr}</div>
                    </div>
                \`).join('');
            }
        };
        es.onerror = () => setTimeout(() => location.reload(), 5000);
    </script>
</body>
</html>`;
    }

    _getStatus() {
        const bundleSize = this._bundle ? `${(this._bundle.length / 1024).toFixed(1)} KB` : 'none';
        const devices = this.server.getConnectedDevices();
        return {
            running: true,
            uptime: this._formatTime(Date.now() - this._startTime),
            tcp: devices.length,
            patch: this._patchCount,
            ack: this._ackCount,
            sse: this._sseClients.size,
            bundle: bundleSize,
            connections: devices
        };
    }

    _formatTime(ms) {
        const s = Math.floor(ms / 1000);
        const m = Math.floor(s / 60);
        const h = Math.floor(m / 60);
        if (h) return `${h}h ${m%60}m`;
        if (m) return `${m}m ${s%60}s`;
        return `${s}s`;
    }

    _getLocalIP() {
        const nets = require('os').networkInterfaces();
        let preferred = null;
        for (const name of Object.keys(nets)) {
            for (const n of nets[name]) {
                const family = typeof n.family === 'string' ? n.family : `IPv${n.family}`;
                if (family === 'IPv4' && !n.internal) {
                    // Prioritize 192.168.x.x (standard home/office networks)
                    if (n.address.startsWith('192.168.')) return n.address;
                    // Fallback to any other non-internal IPv4
                    preferred = n.address;
                }
            }
        }
        return preferred || 'localhost';
    }

    _notify() {
        const data = JSON.stringify(this._getStatus());
        this._sseClients.forEach(c => {
            try { c.write(`data: ${data}\n\n`); } catch(e) { this._sseClients.delete(c); }
        });
    }

    _watchFiles() {
        let watchTimeout = null;
        fs.watch(this.watchDir, { recursive: true }, (evt, file) => {
            if (!file) return;
            const normFile = file.replace(/\\/g, '/');
            
            // STRICT FILTERING: Only reload on source JS changes
            // Ignore everything else (dist, node_modules, .git, data files, logs, etc.)
            if (normFile.includes('node_modules') || 
                normFile.includes('dist') || 
                normFile.includes('.dolphin') ||
                normFile.includes('.git')) return;
            
            if (!normFile.endsWith('.js') && !normFile.endsWith('.jsx')) return;
            
            // Ignore files that are not app.js or server.js if they are in the root
            // (Adjust this if you have a src folder for the app)
            
            console.log(`🔍 Watcher detected change in: ${normFile}`);
            
            // Debounce to prevent multiple reloads for one save
            if (watchTimeout) clearTimeout(watchTimeout);
            watchTimeout = setTimeout(() => {
                console.log(`📝 Rebuilding due to change in: ${normFile}`);
                this.emit('fileChanged', { file: normFile, evt });
            }, 100);
        });
    }

    _renderInspector() {
        if (!this._bundle) return '<h1>No bundle loaded.</h1><p>Save app.jsx to generate binary data.</p>';
        
        const bytes = this._bundle;
        // Correct Parsing based on BinaryParser.kt
        // Header (20 bytes)
        const scrCount = bytes.readUInt16LE(8);
        const compCount = bytes.readUInt16LE(10);
        
        // Skip screens to find components
        let cursor = 20;
        for (let i = 0; i < scrCount; i++) {
            const nameLen = bytes[cursor++];
            cursor += nameLen; // Name
            cursor += 2; // Offset
            cursor += 2; // Count
            const dataLen = bytes.readUInt32LE(cursor);
            cursor += 4;
            cursor += dataLen; // Data
        }

        const comps = [];
        for (let i = 0; i < compCount; i++) {
            if (cursor + 16 > bytes.length - 4) break;
            const bin = bytes.slice(cursor, cursor + 16);
            comps.push(this._decodeBinary(bin, i));
            cursor += 16;
        }

        return `<!DOCTYPE html>
<html>
<head>
    <title>Dolphin Binary Inspector</title>
    <style>
        body { font-family: monospace; background: #0f172a; color: #f8fafc; padding: 20px; }
        h2 { color: #00d2ff; }
        table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 13px; }
        th, td { border: 1px solid #334155; padding: 10px; text-align: left; }
        th { background: #1e293b; color: #94a3b8; text-transform: uppercase; }
        tr:hover { background: rgba(255,255,255,0.05); }
        .flag { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 10px; margin-right: 4px; font-weight: bold; }
        .flag-on { background: #059669; color: white; }
        .flag-off { background: #334155; color: #94a3b8; }
        .hex { color: #f59e0b; }
    </style>
</head>
<body>
    <h2>🌊 Binary Inspector (TITAN-16)</h2>
    <p>Inspecting: ${comps.length} components</p>
    <table>
        <thead>
            <tr>
                <th>Idx</th>
                <th>Type</th>
                <th>Color (Code:Shade)</th>
                <th>Radius</th>
                <th>Flags (Byte 15)</th>
                <th>Hex Dump</th>
            </tr>
        </thead>
        <tbody>
            ${comps.map(c => `
                <tr>
                    <td>${c.idx}</td>
                    <td style="font-weight:bold">${c.type}</td>
                    <td>${c.colorCode}:${c.shade}</td>
                    <td>${c.radius}px</td>
                    <td>
                        ${c.hasBorder ? '<span class="flag flag-on">BORDER</span>' : ''}
                        ${c.hasGradient ? '<span class="flag flag-on">GRADIENT</span>' : ''}
                        ${c.isScrollable ? '<span class="flag flag-on">SCROLL</span>' : ''}
                        ${c.hasAnim ? '<span class="flag flag-on">ANIM</span>' : ''}
                        ${!c.hasBorder && !c.hasGradient && !c.isScrollable && !c.hasAnim ? '<span class="flag flag-off">NONE</span>' : ''}
                    </td>
                    <td class="hex">${c.hex}</td>
                </tr>
            `).join('')}
        </tbody>
    </table>
    <div style="margin-top:20px"><a href="/" style="color:#00d2ff"><- Back to Dashboard</a></div>
</body>
</html>`;
    }

    _decodeBinary(bin, idx) {
        const types = { 
            0x10: 'Button', 0x11: 'Card', 0x12: 'Container', 0x13: 'Column', 0x14: 'Row', 
            0x18: 'TextField', 0x1D: 'AppBar', 0x22: 'GridView', 0x1E: 'ListView' 
        };
        const sig = bin[15];
        return {
            idx,
            type: types[bin[1]] || `0x${bin[1].toString(16)}`,
            shade: bin[2],
            colorCode: bin[3],
            radius: bin[14],
            hasBorder: (sig & 0x04) !== 0,
            hasGradient: (sig & 0x01) !== 0,
            isScrollable: (sig & 0x02) !== 0,
            hasAnim: (sig & 0x10) !== 0,
            hex: Array.from(bin).map(b => b.toString(16).padStart(2, '0')).join(' ')
        };
    }
    pushReload(bundle) {
        this._bundle = bundle;
        this._patchCount++;
        const sent = this.server.broadcast(bundle, 0x01); // FULL_RELOAD
        console.log(`📡 PATCH → ${sent} devices (${bundle ? bundle.length : 0} bytes)`);
    }

    pushScreenPatches(bundle, screens, entry) {
        this._bundle = bundle;
        this._patchCount++;
        
        const devices = this.server.getConnectedDevices();
        if (devices.length === 0) return;
        
        devices.forEach(dev => {
            screens.forEach(screenObj => {
                const screenBinary = Buffer.concat(screenObj.components);
                this.server.patchScreen(dev.id, screenObj.name, {
                    binary: screenBinary,
                    rawData: screenObj.data
                });
            });
            console.log(`📡 All screens Hot Patched for device ${dev.id}`);
        });
    }

    patchScreen(name, screen) {
        this._patchCount++;
        this.server.patchScreen(null, name, screen);
        console.log(`📡 SCREEN PATCH: ${name} → ${this.server.getConnectedDevices().length} devices`);
    }
}
module.exports = { DevServer };