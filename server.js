const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;

// ================= Constantes del juego =================
const WIDTH = 800;
const HEIGHT = 500;
const G = 0.15;
const MAX_POWER = 12;
const CHARGE_SPEED = 0.15;
const CRATER_RADIUS = 25;
const TICK_MS = 1000 / 60;     // simulación
const SNAPSHOT_MS = 1000 / 20; // difusión de estado (20 Hz)

const r1 = (v) => Math.round(v * 10) / 10;

// ================= Lógica del juego (servidor autoritativo) =================
function generateTerrain() {
    const terrain = [];
    const peakX = WIDTH / 2;
    for (let x = 0; x <= WIDTH; x++) {
        const distFromPeak = x - peakX;
        const baseHeight = HEIGHT - 40;
        const mountainHeight = 240 * Math.exp(-Math.pow(distFromPeak / 150, 2));
        terrain.push(baseHeight - mountainHeight);
    }
    return terrain;
}

function updateTankY(terrain, tank) {
    const i = Math.max(0, Math.min(terrain.length - 1, Math.floor(tank.x)));
    tank.y = terrain[i];
}

function newGameState() {
    const terrain = generateTerrain();
    const tanks = [
        { x: 100, y: 0, angle: 45, width: 30, height: 15, barrelLen: 20 },
        { x: 700, y: 0, angle: 135, width: 30, height: 15, barrelLen: 20 },
    ];
    tanks.forEach((t) => updateTankY(terrain, t));
    return {
        terrain,
        tanks,
        projectile: { x: 0, y: 0, vx: 0, vy: 0, radius: 3 },
        turn: 1,
        gameState: 'AIMING', // AIMING | CHARGING | FLIGHT | GAME_OVER
        currentPower: 0,
        winner: null,
        terrainDirty: true,
        events: [],
    };
}

function checkTankCollision(proj, tank) {
    return (
        proj.x >= tank.x - tank.width / 2 &&
        proj.x <= tank.x + tank.width / 2 &&
        proj.y >= tank.y - tank.height &&
        proj.y <= tank.y
    );
}

function destroyTerrain(g, impactX, impactY, radius) {
    const startX = Math.max(0, Math.floor(impactX - radius));
    const endX = Math.min(WIDTH - 1, Math.floor(impactX + radius));
    for (let x = startX; x <= endX; x++) {
        const distanceX = x - impactX;
        const craterDepth = Math.sqrt(radius * radius - distanceX * distanceX);
        const craterBottomY = impactY + craterDepth;
        if (g.terrain[x] < craterBottomY) {
            g.terrain[x] = Math.max(g.terrain[x], craterBottomY);
            if (g.terrain[x] > HEIGHT) g.terrain[x] = HEIGHT;
        }
    }
    g.terrainDirty = true;
    g.tanks.forEach((t) => updateTankY(g.terrain, t));
}

function endTurn(g) {
    g.gameState = 'AIMING';
    g.currentPower = 0;
    g.turn = g.turn === 1 ? 2 : 1;
}

function fire(room) {
    const g = room.game;
    const tank = g.tanks[g.turn - 1];
    const rad = (tank.angle * Math.PI) / 180;
    const barrelX = tank.x + Math.cos(rad) * tank.barrelLen;
    const barrelY = tank.y - tank.height / 2 - Math.sin(rad) * tank.barrelLen;

    g.projectile.x = barrelX;
    g.projectile.y = barrelY;
    g.projectile.vx = Math.cos(rad) * g.currentPower;
    g.projectile.vy = -Math.sin(rad) * g.currentPower;
    g.gameState = 'FLIGHT';
    g.events.push({ kind: 'fire', x: r1(barrelX), y: r1(barrelY) });
}

function impact(room, x, y) {
    const g = room.game;
    g.events.push({ kind: 'impact', x: r1(x), y: r1(y) });
    destroyTerrain(g, x, y, CRATER_RADIUS);
    endTurn(g);
}

function tick(room) {
    const g = room.game;
    const activeIdx = g.turn - 1;
    const activePlayer = room.players[activeIdx];
    const tank = g.tanks[activeIdx];

    // Entrada del jugador en turno
    if ((g.gameState === 'AIMING' || g.gameState === 'CHARGING') && activePlayer) {
        const inp = activePlayer.inputs;
        const limitLeft = g.turn === 1 ? 10 : WIDTH / 2 + 20;
        const limitRight = g.turn === 1 ? WIDTH / 2 - 20 : WIDTH - 10;
        if (inp.left) tank.x = Math.max(limitLeft, tank.x - 1.5);
        if (inp.right) tank.x = Math.min(limitRight, tank.x + 1.5);
        if (inp.up) {
            if (g.turn === 1) tank.angle = Math.min(90, tank.angle + 1);
            else tank.angle = Math.max(90, tank.angle - 1);
        }
        if (inp.down) {
            if (g.turn === 1) tank.angle = Math.max(0, tank.angle - 1);
            else tank.angle = Math.min(180, tank.angle + 1);
        }
    }

    // Carga de potencia
    if (g.gameState === 'CHARGING') {
        g.currentPower += CHARGE_SPEED;
        if (g.currentPower >= MAX_POWER) {
            g.currentPower = MAX_POWER;
            fire(room);
            broadcastSnapshot(room, true);
        }
    }

    // Vuelo del proyectil
    if (g.gameState === 'FLIGHT') {
        const p = g.projectile;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += G;

        for (let i = 0; i < 2; i++) {
            if (checkTankCollision(p, g.tanks[i])) {
                const t = g.tanks[i];
                g.events.push({ kind: 'tankHit', x: r1(t.x), y: r1(t.y - t.height / 2) });
                g.winner = i === 0 ? 'JUGADOR 2' : 'JUGADOR 1';
                g.gameState = 'GAME_OVER';
                broadcastSnapshot(room, true);
                return;
            }
        }

        const ix = Math.floor(p.x);
        if (ix >= 0 && ix < WIDTH) {
            if (p.y >= g.terrain[ix]) {
                impact(room, p.x, p.y);
                broadcastSnapshot(room, true);
            }
        } else if (p.y > HEIGHT || p.x < 0 || p.x > WIDTH) {
            endTurn(g);
            broadcastSnapshot(room, true);
        }
    }

    // Gravedad de los tanques
    g.tanks.forEach((t) => updateTankY(g.terrain, t));
}

// ================= Salas =================
const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeCode() {
    let code;
    do {
        code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    } while (rooms.has(code));
    return code;
}

function createRoom() {
    const room = {
        code: makeCode(),
        players: [null, null], // { ws, inputs:{left,right,up,down} }
        phase: 'waiting',      // waiting | playing
        game: null,
        lastSnapshot: 0,
    };
    rooms.set(room.code, room);
    return room;
}

function send(ws, msg) {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function broadcast(room, msg) {
    const data = JSON.stringify(msg);
    room.players.forEach((p) => {
        if (p && p.ws.readyState === 1) p.ws.send(data);
    });
}

function buildSnapshot(room) {
    const g = room.game;
    const snap = {
        t: 'state',
        turn: g.turn,
        gameState: g.gameState,
        power: r1(g.currentPower),
        winner: g.winner,
        tanks: g.tanks.map((tk) => ({ x: r1(tk.x), y: r1(tk.y), angle: tk.angle })),
        events: g.events,
    };
    if (g.gameState === 'FLIGHT') snap.proj = { x: r1(g.projectile.x), y: r1(g.projectile.y) };
    if (g.terrainDirty) {
        snap.terrain = g.terrain.map((v) => Math.round(v));
        g.terrainDirty = false;
    }
    g.events = [];
    return snap;
}

function broadcastSnapshot(room, force = false) {
    const now = Date.now();
    if (!force && now - room.lastSnapshot < SNAPSHOT_MS) return;
    room.lastSnapshot = now;
    broadcast(room, buildSnapshot(room));
}

function startGame(room) {
    room.phase = 'playing';
    room.game = newGameState();
    room.players.forEach((p) => {
        if (p) p.inputs = { left: false, right: false, up: false, down: false };
    });
    broadcast(room, { t: 'start' });
    broadcastSnapshot(room, true);
}

function joinRoom(client, room) {
    const slot = room.players[0] === null ? 0 : room.players[1] === null ? 1 : -1;
    if (slot === -1) {
        send(client.ws, { t: 'error', msg: 'La sala está llena.' });
        return;
    }
    if (room.phase === 'playing') {
        send(client.ws, { t: 'error', msg: 'Esa sala ya está en partida.' });
        return;
    }
    room.players[slot] = { ws: client.ws, inputs: { left: false, right: false, up: false, down: false } };
    client.room = room;
    client.playerIndex = slot;
    send(client.ws, { t: 'joined', room: room.code, player: slot + 1 });
    if (room.players[0] && room.players[1]) startGame(room);
}

function leaveRoom(client) {
    const room = client.room;
    if (!room) return;
    room.players[client.playerIndex] = null;
    client.room = null;
    client.playerIndex = -1;
    const remaining = room.players.filter(Boolean);
    if (remaining.length === 0) {
        rooms.delete(room.code);
        return;
    }
    room.phase = 'waiting';
    room.game = null;
    remaining.forEach((p) => send(p.ws, { t: 'peerLeft' }));
}

// ================= Bucle global de simulación =================
setInterval(() => {
    rooms.forEach((room) => {
        if (room.phase !== 'playing' || !room.game) return;
        tick(room);
        broadcastSnapshot(room);
    });
}, TICK_MS);

// ================= Servidor HTTP + WebSocket =================
const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.json({ ok: true, rooms: rooms.size }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.on('pong', () => (ws.isAlive = true));

    const client = { ws, room: null, playerIndex: -1 };

    ws.on('message', (raw) => {
        let msg;
        try {
            msg = JSON.parse(raw);
        } catch {
            return;
        }

        switch (msg.t) {
            case 'create':
                if (client.room) leaveRoom(client);
                joinRoom(client, createRoom());
                break;

            case 'quick': {
                if (client.room) leaveRoom(client);
                let room = [...rooms.values()].find(
                    (r) => r.phase === 'waiting' && r.players.filter(Boolean).length === 1
                );
                if (!room) room = createRoom();
                joinRoom(client, room);
                break;
            }

            case 'join': {
                if (client.room) leaveRoom(client);
                const code = String(msg.room || '').toUpperCase().trim();
                const room = rooms.get(code);
                if (!room) send(ws, { t: 'error', msg: `No existe la sala "${code}".` });
                else joinRoom(client, room);
                break;
            }

            case 'input': {
                const room = client.room;
                if (!room || room.phase !== 'playing') return;
                const p = room.players[client.playerIndex];
                if (p && typeof msg.key === 'string' && msg.key in p.inputs) {
                    p.inputs[msg.key] = !!msg.v;
                }
                break;
            }

            case 'chargeStart': {
                const room = client.room;
                if (!room || room.phase !== 'playing' || !room.game) return;
                const g = room.game;
                if (g.turn - 1 !== client.playerIndex || g.gameState !== 'AIMING') return;
                g.gameState = 'CHARGING';
                g.currentPower = 0;
                break;
            }

            case 'fire': {
                const room = client.room;
                if (!room || room.phase !== 'playing' || !room.game) return;
                const g = room.game;
                if (g.turn - 1 !== client.playerIndex || g.gameState !== 'CHARGING') return;
                fire(room);
                broadcastSnapshot(room, true);
                break;
            }

            case 'restart': {
                const room = client.room;
                if (!room || room.phase !== 'playing' || !room.game) return;
                if (room.game.gameState !== 'GAME_OVER') return;
                room.game = newGameState();
                broadcastSnapshot(room, true);
                break;
            }
        }
    });

    ws.on('close', () => leaveRoom(client));
    ws.on('error', () => leaveRoom(client));
});

// Heartbeat para limpiar conexiones muertas (proxies/Render)
const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
        if (ws.isAlive === false) return ws.terminate();
        ws.isAlive = false;
        ws.ping();
    });
}, 30000);
wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, () => {
    console.log(`Servidor listo en http://localhost:${PORT}`);
});
