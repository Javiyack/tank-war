(() => {
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');

    const WIDTH = canvas.width;
    const HEIGHT = canvas.height;
    const G = 0.15;
    const MAX_POWER = 12;
    const CHARGE_SPEED = 0.15;
    const RENDER_DELAY = 100; // ms de buffer para interpolación

    // ---------- UI ----------
    const lobby = document.getElementById('lobby');
    const menuPanel = document.getElementById('menuPanel');
    const waitPanel = document.getElementById('waitPanel');
    const menuError = document.getElementById('menuError');
    const connStatus = document.getElementById('connStatus');
    const codeInput = document.getElementById('codeInput');
    const roomCodeEl = document.getElementById('roomCode');
    const waitMsg = document.getElementById('waitMsg');

    // ---------- Estado ----------
    let ws = null;
    let myPlayer = 0;       // 1 o 2
    let roomCode = null;
    let playing = false;

    let terrain = null;
    let prevSnap = null;
    let currSnap = null;
    let displayPower = 0;

    let particles = [];
    let trails = [];
    let screenShake = { x: 0, y: 0, duration: 0, intensity: 0 };

    // ---------- Conexión ----------
    function connect() {
        const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
        ws = new WebSocket(url);

        ws.onopen = () => {
            connStatus.textContent = 'Conectado ✔';
        };
        ws.onmessage = (e) => {
            let msg;
            try { msg = JSON.parse(e.data); } catch { return; }
            handleMessage(msg);
        };
        ws.onclose = () => {
            playing = false;
            lobby.style.display = 'flex';
            menuPanel.classList.remove('hidden');
            waitPanel.classList.add('hidden');
            menuError.textContent = 'Conexión perdida. Recarga la página (F5).';
            connStatus.textContent = 'Desconectado ✘';
        };
    }

    function send(msg) {
        if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
    }

    // ---------- Lobby ----------
    function showWait(msg) {
        menuPanel.classList.add('hidden');
        waitPanel.classList.remove('hidden');
        lobby.style.display = 'flex';
        if (msg) waitMsg.textContent = msg;
        else waitMsg.textContent = 'Esperando oponente...';
    }

    document.getElementById('btnQuick').addEventListener('click', () => {
        menuError.textContent = '';
        send({ t: 'quick' });
    });
    document.getElementById('btnCreate').addEventListener('click', () => {
        menuError.textContent = '';
        send({ t: 'create' });
    });
    document.getElementById('btnJoin').addEventListener('click', () => {
        menuError.textContent = '';
        const code = codeInput.value.trim().toUpperCase();
        if (code.length !== 4) {
            menuError.textContent = 'El código tiene 4 caracteres.';
            return;
        }
        send({ t: 'join', room: code });
    });
    codeInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') document.getElementById('btnJoin').click();
        e.stopPropagation();
    });

    // ---------- Mensajes del servidor ----------
    function handleMessage(msg) {
        switch (msg.t) {
            case 'joined':
                myPlayer = msg.player;
                roomCode = msg.room;
                roomCodeEl.textContent = msg.room;
                showWait();
                break;

            case 'start':
                playing = true;
                lobby.style.display = 'none';
                prevSnap = null;
                currSnap = null;
                particles = [];
                trails = [];
                displayPower = 0;
                break;

            case 'state':
                if (msg.terrain) terrain = msg.terrain;
                prevSnap = currSnap;
                currSnap = Object.assign({}, msg, { at: performance.now() });
                if (msg.gameState !== 'CHARGING') displayPower = msg.power;
                else displayPower = Math.max(displayPower, msg.power);
                (msg.events || []).forEach(handleEvent);
                break;

            case 'peerLeft':
                playing = false;
                showWait('Tu oponente se desconectó. Esperando a otro jugador...');
                break;

            case 'error':
                menuError.textContent = msg.msg;
                break;
        }
    }

    function handleEvent(ev) {
        if (ev.kind === 'fire') {
            createExplosion(ev.x, ev.y, 8);
            triggerShake(2, 8);
        } else if (ev.kind === 'impact') {
            createExplosion(ev.x, ev.y, 25);
            triggerShake(8, 18);
        } else if (ev.kind === 'tankHit') {
            createExplosion(ev.x, ev.y, 50);
            triggerShake(15, 40);
        }
    }

    // ---------- Entrada de teclado ----------
    const keyMap = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

    window.addEventListener('keydown', (e) => {
        if (!playing) return;
        if (keyMap[e.code]) {
            send({ t: 'input', key: keyMap[e.code], v: true });
            e.preventDefault();
        }
        if (e.code === 'Space' && !e.repeat) {
            send({ t: 'chargeStart' });
            e.preventDefault();
        }
        if (e.code === 'KeyR') send({ t: 'restart' });
    });

    window.addEventListener('keyup', (e) => {
        if (!playing) return;
        if (keyMap[e.code]) send({ t: 'input', key: keyMap[e.code], v: false });
        if (e.code === 'Space') send({ t: 'fire' });
    });

    window.addEventListener('blur', () => {
        ['left', 'right', 'up', 'down'].forEach((k) => send({ t: 'input', key: k, v: false }));
    });

    // ---------- Efectos visuales (locales) ----------
    function createExplosion(x, y, count = 20) {
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = Math.random() * 4 + 2;
            particles.push({
                x, y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 1.0,
                decay: Math.random() * 0.03 + 0.015,
            });
        }
    }

    function triggerShake(intensity, duration) {
        screenShake.intensity = intensity;
        screenShake.duration = duration;
    }

    // ---------- Interpolación ----------
    function getRenderState() {
        if (!currSnap) return null;
        if (!prevSnap) return currSnap;

        const now = performance.now() - RENDER_DELAY;
        const span = currSnap.at - prevSnap.at;
        let a = span > 0 ? (now - currSnap.at) / span : 1;
        a = Math.max(0, Math.min(1, a));

        const lerp = (p, c) => p + (c - p) * a;
        const tanks = currSnap.tanks.map((t, i) => {
            const pt = (prevSnap.tanks && prevSnap.tanks[i]) || t;
            return { x: lerp(pt.x, t.x), y: lerp(pt.y, t.y), angle: lerp(pt.angle, t.angle) };
        });

        let proj = null;
        if (currSnap.proj) {
            const pp = prevSnap.proj || currSnap.proj;
            proj = { x: lerp(pp.x, currSnap.proj.x), y: lerp(pp.y, currSnap.proj.y) };
        }

        return Object.assign({}, currSnap, { tanks, proj });
    }

    // ---------- Bucle de render ----------
    function update() {
        if (screenShake.duration > 0) {
            screenShake.x = (Math.random() - 0.5) * screenShake.intensity;
            screenShake.y = (Math.random() - 0.5) * screenShake.intensity;
            screenShake.duration--;
        } else {
            screenShake.x = 0;
            screenShake.y = 0;
        }

        if (currSnap && currSnap.gameState === 'CHARGING') {
            displayPower = Math.min(MAX_POWER, displayPower + CHARGE_SPEED);
        }

        particles.forEach((p) => {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += G * 0.2;
            p.life -= p.decay;
        });
        particles = particles.filter((p) => p.life > 0);

        trails.forEach((t) => (t.life -= 0.02));
        trails = trails.filter((t) => t.life > 0);
    }

    function draw() {
        const rs = getRenderState();

        ctx.save();
        ctx.translate(screenShake.x, screenShake.y);

        ctx.fillStyle = '#000';
        ctx.fillRect(-20, -20, WIDTH + 40, HEIGHT + 40);

        // Terreno
        if (terrain) {
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, terrain[0]);
            for (let x = 1; x < WIDTH; x++) ctx.lineTo(x, terrain[x]);
            ctx.stroke();
        }

        // Estela
        ctx.fillStyle = '#fff';
        trails.forEach((t) => {
            if (Math.random() > 0.1) ctx.fillRect(t.x, t.y, 2, 2);
        });

        // Partículas
        ctx.strokeStyle = '#fff';
        particles.forEach((p) => {
            ctx.lineWidth = p.life * 2;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - p.vx * 1.5, p.y - p.vy * 1.5);
            ctx.stroke();
        });

        if (rs) {
            drawTank(rs.tanks[0], myPlayer === 1);
            drawTank(rs.tanks[1], myPlayer === 2);

            if (rs.gameState === 'FLIGHT' && rs.proj) {
                if (Math.random() > 0.3) trails.push({ x: rs.proj.x, y: rs.proj.y, life: 1.0 });
                ctx.fillStyle = '#fff';
                ctx.beginPath();
                ctx.arc(rs.proj.x, rs.proj.y, 3, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        ctx.restore();

        // ---------- HUD ----------
        if (rs && playing) {
            ctx.fillStyle = '#fff';
            ctx.font = '16px monospace';

            const myTurn = rs.turn === myPlayer;
            ctx.fillStyle = myTurn ? '#7fff7f' : '#fff';
            ctx.fillText(myTurn ? '▶ ¡TU TURNO!' : 'TURNO DEL RIVAL', 20, 30);

            ctx.fillStyle = '#fff';
            ctx.fillText(`Ángulo P1: ${Math.round(rs.tanks[0].angle)}°`, 20, 60);
            ctx.fillText(`Ángulo P2: ${Math.round(180 - rs.tanks[1].angle)}°`, WIDTH - 160, 60);
            ctx.fillText(`SALA: ${roomCode}`, WIDTH - 160, 30);
            ctx.fillText(`ERES: J${myPlayer}`, 20, HEIGHT - 15);

            if (rs.gameState === 'CHARGING') {
                ctx.fillText('POTENCIA:', 20, 90);
                ctx.strokeStyle = '#fff';
                ctx.strokeRect(110, 77, 100, 15);
                ctx.fillRect(110, 77, (displayPower / MAX_POWER) * 100, 15);
            }

            if (rs.gameState === 'GAME_OVER') {
                const winnerNum = rs.winner === 'JUGADOR 1' ? 1 : 2;
                ctx.fillStyle = 'rgba(0,0,0,0.85)';
                ctx.fillRect(0, 0, WIDTH, HEIGHT);
                ctx.fillStyle = winnerNum === myPlayer ? '#7fff7f' : '#ff5555';
                ctx.font = '30px monospace';
                ctx.textAlign = 'center';
                ctx.fillText(winnerNum === myPlayer ? '¡HAS GANADO!' : 'HAS PERDIDO', WIDTH / 2, HEIGHT / 2 - 20);
                ctx.fillStyle = '#fff';
                ctx.font = '18px monospace';
                ctx.fillText('Presiona [ R ] para la revancha', WIDTH / 2, HEIGHT / 2 + 30);
                ctx.textAlign = 'left';
            }
        }
    }

    function drawTank(tank, isMine) {
        ctx.save();
        ctx.strokeStyle = isMine ? '#7fff7f' : '#fff';
        ctx.lineWidth = 2;
        ctx.translate(tank.x, tank.y);
        ctx.beginPath();
        ctx.moveTo(-15, 0);
        ctx.lineTo(-15, -15);
        ctx.lineTo(15, -15);
        ctx.lineTo(15, 0);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = isMine ? '#7fff7f' : '#fff';
        ctx.lineWidth = 3;
        ctx.translate(tank.x, tank.y - 15 / 2);
        const rad = (tank.angle * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(rad) * 20, -Math.sin(rad) * 20);
        ctx.stroke();
        ctx.restore();
    }

    function loop() {
        update();
        draw();
        requestAnimationFrame(loop);
    }

    connect();
    loop();
})();
