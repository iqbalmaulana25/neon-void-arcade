// NEON VOID — Starfall Defender
// A complete arcade space shooter in one module: waves of three enemy classes,
// particle combat, a parallax starfield and a full title / play / game-over loop.
// Screenshot mode: open with ?shot=title|play|boss|over to render a fixed frame.

const W = 960, H = 540;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

// Deterministic RNG (mulberry32) so screenshot states are reproducible.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20261202);

// ---------- input ----------
const keys = new Set();
let mouseDown = false, mouseX = W / 2, mouseY = H - 90;
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyP' && state.mode === 'play') state.paused = !state.paused;
  if ((e.code === 'Space' || e.code === 'Enter') && state.mode !== 'play') startGame();
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouseX = ((e.clientX - r.left) / r.width) * W;
  mouseY = ((e.clientY - r.top) / r.height) * H;
});
canvas.addEventListener('pointerdown', () => { mouseDown = true; if (state.mode !== 'play') startGame(); });
addEventListener('pointerup', () => { mouseDown = false; });
canvas.addEventListener('click', () => { if (state.mode !== 'play') startGame(); });

// ---------- audio (synthesised, no assets) ----------
let AC = null;
function beep(freq, dur, type = 'square', vol = 0.05, slide = 0) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), AC.currentTime + dur);
    g.gain.setValueAtTime(vol, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
    o.connect(g).connect(AC.destination);
    o.start(); o.stop(AC.currentTime + dur);
  } catch { /* audio is decoration; the game runs silent without it */ }
}
const sfx = {
  shoot: () => beep(880, 0.07, 'square', 0.018, -420),
  boom: () => beep(140, 0.28, 'sawtooth', 0.06, -110),
  hurt: () => beep(220, 0.3, 'triangle', 0.08, -160),
  power: () => { beep(520, 0.09, 'square', 0.04); setTimeout(() => beep(780, 0.12, 'square', 0.04), 70); },
  boss: () => beep(82, 0.7, 'sawtooth', 0.07, 40),
};

// ---------- world state ----------
const state = {
  mode: 'title', // title | play | over
  paused: false,
  t: 0, score: 0, lives: 3, wave: 0, waveT: 0, spawnLeft: 0, betweenT: 0,
  shake: 0, flash: 0,
};
const player = { x: W / 2, y: H - 80, r: 13, speed: 330, fireT: 0, invT: 0, weapon: 1, weaponT: 0, shield: 0 };
let bullets = [], enemyBullets = [], enemies = [], parts = [], powers = [], stars = [];
for (let i = 0; i < 130; i++) stars.push({ x: rand() * W, y: rand() * H, z: 0.3 + rand() * 0.7, s: rand() * 1.8 + 0.4 });

function startGame() {
  state.mode = 'play'; state.paused = false;
  state.score = 0; state.lives = 3; state.wave = 0; state.betweenT = 0.6;
  bullets = []; enemyBullets = []; enemies = []; parts = []; powers = [];
  player.x = W / 2; player.y = H - 80; player.weapon = 1; player.shield = 0; player.invT = 1.2;
}

function spawnWave(n) {
  state.wave = n;
  state.waveT = 0;
  if (n % 5 === 0) {
    state.spawnLeft = 0;
    enemies.push({ kind: 'boss', x: W / 2, y: -60, r: 46, hp: 60 + n * 4, maxhp: 60 + n * 4, vy: 26, ph: 0, fireT: 1.4 });
    sfx.boss();
  } else {
    state.spawnLeft = 4 + n * 2;
  }
}

function spawnEnemy() {
  const roll = rand();
  const x = 50 + rand() * (W - 100);
  if (roll < 0.55) enemies.push({ kind: 'drone', x, y: -24, r: 14, hp: 1, vy: 62 + state.wave * 5, ph: rand() * 6.28, fireT: 1 + rand() * 2 });
  else if (roll < 0.85) enemies.push({ kind: 'weaver', x, y: -24, r: 13, hp: 2, vy: 48 + state.wave * 4, ph: rand() * 6.28, fireT: 1 + rand() * 2 });
  else enemies.push({ kind: 'carrier', x, y: -34, r: 22, hp: 5, vy: 30 + state.wave * 2, ph: rand() * 6.28, fireT: 0.8 + rand() });
}

function burst(x, y, color, n, spd = 150) {
  for (let i = 0; i < n; i++) {
    const a = rand() * 6.283, v = (0.25 + rand() * 0.75) * spd;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.45 + rand() * 0.5, max: 0.95, color, r: 1 + rand() * 2.4 });
  }
}

function killEnemy(e) {
  state.score += e.kind === 'boss' ? 2000 : e.kind === 'carrier' ? 250 : e.kind === 'weaver' ? 150 : 100;
  burst(e.x, e.y, e.kind === 'carrier' || e.kind === 'boss' ? '#ffb347' : '#ff5d7a', e.kind === 'boss' ? 70 : e.kind === 'carrier' ? 30 : 16, e.kind === 'boss' ? 260 : 150);
  if (e.kind === 'boss') { state.shake = 14; state.flash = 0.4; powers.push({ x: e.x - 26, y: e.y, vy: 66, kind: 'shield', ph: 1 }, { x: e.x + 26, y: e.y, vy: 66, kind: 'spread', ph: 2 }); }
  sfx.boom();
  if (e.kind === 'carrier' && rand() < 0.65) {
    const kinds = ['spread', 'rapid', 'shield'];
    powers.push({ x: e.x, y: e.y, vy: 66, kind: kinds[Math.floor(rand() * kinds.length)], ph: rand() * 6.28 });
  }
}

function hurtPlayer() {
  if (player.invT > 0) return;
  if (player.shield > 0) { player.shield--; player.invT = 1; burst(player.x, player.y, '#57e6ff', 14, 120); return; }
  state.lives--; player.invT = 1.6; state.shake = 10; state.flash = 0.5;
  burst(player.x, player.y, '#57e6ff', 26, 190);
  sfx.hurt();
  if (state.lives <= 0) { state.mode = 'over'; burst(player.x, player.y, '#ffffff', 46, 240); }
}

// ---------- update ----------
function update(dt) {
  state.t += dt;
  for (const s of stars) { s.y += s.z * 42 * dt; if (s.y > H) { s.y = -2; s.x = rand() * W; } }
  parts = parts.filter((p) => (p.life -= dt) > 0);
  for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.98; p.vy *= 0.98; }
  if (state.mode !== 'play' || state.paused) return;

  // player movement: keys, else drift toward the pointer
  let mx = 0, my = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) mx -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) mx += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) my -= 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) my += 1;
  if (mx || my) { player.x += mx * player.speed * dt; player.y += my * player.speed * dt; }
  else if (mouseDown) { player.x += (mouseX - player.x) * Math.min(1, dt * 9); player.y += (mouseY - player.y) * Math.min(1, dt * 9); }
  player.x = Math.max(20, Math.min(W - 20, player.x));
  player.y = Math.max(60, Math.min(H - 24, player.y));
  player.invT = Math.max(0, player.invT - dt);
  if (player.weaponT > 0 && (player.weaponT -= dt) <= 0) player.weapon = 1;

  // firing
  player.fireT -= dt;
  const firing = keys.has('Space') || mouseDown;
  if (firing && player.fireT <= 0) {
    player.fireT = player.weapon === 2 ? 0.11 : 0.17;
    bullets.push({ x: player.x, y: player.y - 16, vy: -520, vx: 0 });
    if (player.weapon === 3) {
      bullets.push({ x: player.x - 9, y: player.y - 10, vy: -500, vx: -70 });
      bullets.push({ x: player.x + 9, y: player.y - 10, vy: -500, vx: 70 });
    }
    sfx.shoot();
  }

  // waves
  if (state.spawnLeft > 0) {
    state.waveT -= dt;
    if (state.waveT <= 0) { spawnEnemy(); state.spawnLeft--; state.waveT = Math.max(0.24, 0.85 - state.wave * 0.045); }
  } else if (enemies.length === 0) {
    state.betweenT -= dt;
    if (state.betweenT <= 0) { spawnWave(state.wave + 1); state.betweenT = 2.2; }
  }

  // bullets
  bullets = bullets.filter((b) => (b.y += b.vy * dt, b.x += b.vx * dt, b.y > -20 && b.x > -10 && b.x < W + 10));
  enemyBullets = enemyBullets.filter((b) => (b.y += b.vy * dt, b.x += (b.vx || 0) * dt, b.y < H + 16 && b.y > -16));

  // enemies
  for (const e of enemies) {
    e.ph += dt * 2.1;
    if (e.kind === 'boss') {
      if (e.y < 96) e.y += e.vy * dt;
      else e.x = W / 2 + Math.sin(e.ph * 0.45) * 250;
      e.fireT -= dt;
      if (e.fireT <= 0 && e.y > 40) {
        e.fireT = 1.15;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * 6.283 + e.ph;
          enemyBullets.push({ x: e.x, y: e.y + 18, vx: Math.cos(a) * 128, vy: Math.abs(Math.sin(a)) * 128 + 40 });
        }
        const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy) || 1;
        enemyBullets.push({ x: e.x, y: e.y + 30, vx: (dx / d) * 215, vy: (dy / d) * 215 });
        if (rand() < 0.6) spawnEnemy();
      }
      if (Math.hypot(e.x - player.x, e.y - player.y) < e.r + player.r - 6) hurtPlayer();
      continue;
    }
    e.y += e.vy * dt;
    if (e.kind === 'weaver') e.x += Math.sin(e.ph) * 66 * dt;
    if (e.kind === 'drone') e.x += Math.sin(e.ph * 0.7) * 22 * dt;
    e.fireT -= dt;
    if (e.fireT <= 0 && e.y > 10 && e.y < H - 190) {
      e.fireT = 1.6 + rand() * 1.8;
      const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy) || 1;
      enemyBullets.push({ x: e.x, y: e.y + 10, vx: (dx / d) * 168, vy: (dy / d) * 168 });
    }
    if (Math.hypot(e.x - player.x, e.y - player.y) < e.r + player.r - 3) { e.hp = 0; hurtPlayer(); }
  }
  enemies = enemies.filter((e) => e.y < H + 44);
  for (const b of bullets) {
    for (const e of enemies) {
      if (e.hp > 0 && Math.abs(b.x - e.x) < e.r + 3 && Math.abs(b.y - e.y) < e.r + 5) { e.hp--; b.y = -999; burst(b.x, b.y + 8, '#ffe066', 3, 70); break; }
    }
  }
  bullets = bullets.filter((b) => b.y > -20);
  for (const e of [...enemies]) if (e.hp <= 0) { killEnemy(e); enemies.splice(enemies.indexOf(e), 1); }
  for (const b of [...enemyBullets]) {
    if (Math.hypot(b.x - player.x, b.y - player.y) < player.r - 2) { enemyBullets.splice(enemyBullets.indexOf(b), 1); hurtPlayer(); }
  }

  // power-ups
  for (const p of [...powers]) {
    p.y += p.vy * dt; p.ph += dt * 3;
    if (Math.hypot(p.x - player.x, p.y - player.y) < 26) {
      powers.splice(powers.indexOf(p), 1);
      if (p.kind === 'shield') player.shield = Math.min(2, player.shield + 1);
      else { player.weapon = p.kind === 'spread' ? 3 : 2; player.weaponT = 11; }
      state.score += 50; sfx.power();
    } else if (p.y > H + 20) powers.splice(powers.indexOf(p), 1);
  }
  state.shake = Math.max(0, state.shake - dt * 26);
  state.flash = Math.max(0, state.flash - dt * 1.8);
}

// ---------- draw ----------
function ship(x, y, scale, body, trim) {
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -16); ctx.lineTo(5, -2); ctx.lineTo(15, 10); ctx.lineTo(15, 14); ctx.lineTo(5, 11);
  ctx.lineTo(0, 14); ctx.lineTo(-5, 11); ctx.lineTo(-15, 14); ctx.lineTo(-15, 10); ctx.lineTo(-5, -2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = trim;
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(3.4, 0); ctx.lineTo(0, 6); ctx.lineTo(-3.4, 0); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function draw() {
  ctx.fillStyle = '#05060f'; ctx.fillRect(0, 0, W, H);
  // nebula wash
  const g = ctx.createRadialGradient(W * 0.72, H * 0.2, 40, W * 0.72, H * 0.2, 520);
  g.addColorStop(0, 'rgba(64,32,120,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (const s of stars) { ctx.globalAlpha = 0.35 + s.z * 0.6; ctx.fillStyle = '#cfe4ff'; ctx.fillRect(s.x, s.y, s.s, s.s); }
  ctx.globalAlpha = 1;

  ctx.save();
  if (state.shake > 0) ctx.translate((rand() - 0.5) * state.shake, (rand() - 0.5) * state.shake);

  for (const p of powers) {
    const c = p.kind === 'shield' ? '#57e6ff' : p.kind === 'spread' ? '#ff5dd2' : '#ffe066';
    ctx.strokeStyle = c; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 10 + Math.sin(p.ph) * 1.6, 0, 6.283); ctx.stroke();
    ctx.fillStyle = c; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(p.kind === 'shield' ? 'S' : p.kind === 'spread' ? 'W' : 'R', p.x, p.y + 4);
  }
  ctx.fillStyle = '#aefcff';
  for (const b of bullets) ctx.fillRect(b.x - 1.6, b.y - 7, 3.2, 11);
  ctx.fillStyle = '#ff8fa3';
  for (const b of enemyBullets) { ctx.beginPath(); ctx.arc(b.x, b.y, 3.4, 0, 6.283); ctx.fill(); }

  for (const e of enemies) {
    if (e.kind === 'boss') {
      ctx.fillStyle = '#3d1663';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 6.283); ctx.fill();
      ctx.strokeStyle = '#ff5d7a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r - 4, 0, 6.283); ctx.stroke();
      ship(e.x, e.y + 6, -1.7, '#8b2fc9', '#ffe066');
      ctx.fillStyle = '#1c0b33'; ctx.fillRect(W / 2 - 190, 44, 380, 8);
      ctx.fillStyle = '#ff5d7a'; ctx.fillRect(W / 2 - 190, 44, 380 * Math.max(0, e.hp / e.maxhp), 8);
      ctx.fillStyle = '#ffd9e2'; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('VOID LEVIATHAN', W / 2, 40);
    }
    else if (e.kind === 'drone') ship(e.x, e.y, -0.9, '#ff5d7a', '#ffd166');
    else if (e.kind === 'weaver') ship(e.x, e.y, -0.85, '#c95dff', '#aefcff');
    else {
      ctx.fillStyle = '#ff9046';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#5b2a86';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 0.55, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 0.22, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#2b0f3d'; ctx.fillRect(e.x - e.r, e.y - e.r - 9, e.r * 2, 3.4);
      ctx.fillStyle = '#7dff6a'; ctx.fillRect(e.x - e.r, e.y - e.r - 9, e.r * 2 * (e.hp / 5), 3.4);
    }
  }

  // player (blink while invulnerable)
  if (state.mode !== 'over' && !(player.invT > 0 && Math.floor(state.t * 14) % 2 === 0)) {
    ship(player.x, player.y, 1, '#39d0ff', '#e8fbff');
    ctx.fillStyle = '#ffb347';
    ctx.beginPath(); ctx.moveTo(player.x - 4, player.y + 15); ctx.lineTo(player.x, player.y + 24 + Math.sin(state.t * 31) * 3); ctx.lineTo(player.x + 4, player.y + 15); ctx.fill();
    if (player.shield > 0) { ctx.strokeStyle = 'rgba(87,230,255,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(player.x, player.y, 24, 0, 6.283); ctx.stroke(); }
  }
  for (const p of parts) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r); }
  ctx.globalAlpha = 1;
  ctx.restore();

  if (state.flash > 0) { ctx.fillStyle = `rgba(255,70,90,${state.flash * 0.35})`; ctx.fillRect(0, 0, W, H); }

  // HUD
  ctx.fillStyle = '#dfe9ff'; ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(`SCORE ${state.score.toLocaleString('en-US')}`, 18, 28);
  ctx.textAlign = 'center';
  ctx.fillText(state.wave > 0 ? `WAVE ${state.wave}` : 'GET READY', W / 2, 28);
  ctx.textAlign = 'right';
  ctx.fillText(`HULL ${'♥'.repeat(Math.max(0, state.lives))}`, W - 18, 28);
  if (player.weaponT > 0) { ctx.fillStyle = '#ffe066'; ctx.font = '12px system-ui'; ctx.textAlign = 'left'; ctx.fillText(player.weapon === 3 ? 'WIDE CANNON' : 'RAPID FIRE', 18, 50); }
  if (player.shield > 0) { ctx.fillStyle = '#57e6ff'; ctx.font = '12px system-ui'; ctx.textAlign = 'right'; ctx.fillText(`SHIELD ×${player.shield}`, W - 18, 50); }

  if (state.mode === 'title') panel('NEON VOID', 'STARFALL DEFENDER', ['Hold SPACE to fire. Carriers drop power-ups:', 'W wide cannon · R rapid fire · S shield.', '', 'Click or press ENTER to launch']);
  if (state.mode === 'over') panel('GAME OVER', `Final score ${state.score.toLocaleString('en-US')} · Wave ${state.wave}`, ['Click or press ENTER to fly again']);
  if (state.paused) panel('PAUSED', '', ['Press P to resume']);
}

function panel(title, sub, lines) {
  ctx.fillStyle = 'rgba(4,6,20,0.72)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#57e6ff'; ctx.font = 'bold 64px system-ui';
  ctx.fillText(title, W / 2, 218);
  ctx.fillStyle = '#ff5dd2'; ctx.font = 'bold 19px system-ui';
  if (sub) ctx.fillText(sub, W / 2, 256);
  ctx.fillStyle = '#dfe9ff'; ctx.font = '16px system-ui';
  lines.forEach((l, i) => ctx.fillText(l, W / 2, 302 + i * 24));
}

// ---------- screenshot states ----------
function shotState(kind) {
  state.mode = kind === 'over' ? 'over' : 'play';
  state.score = 12450; state.lives = 2; state.wave = 4;
  player.x = 430; player.y = 430; player.shield = 1; player.weapon = 3; player.weaponT = 8;
  const put = (k, x, y) => enemies.push({ kind: k, x, y, r: k === 'carrier' ? 22 : 14, hp: k === 'carrier' ? 3 : 1, vy: 0, ph: 1, fireT: 9 });
  put('drone', 210, 120); put('drone', 690, 90); put('weaver', 560, 180); put('carrier', 330, 210); put('drone', 800, 240);
  bullets.push({ x: 430, y: 380, vy: 0, vx: 0 }, { x: 421, y: 330, vy: 0, vx: 0 }, { x: 439, y: 330, vy: 0, vx: 0 }, { x: 430, y: 270, vy: 0, vx: 0 });
  enemyBullets.push({ x: 520, y: 300 }, { x: 260, y: 260 });
  powers.push({ x: 620, y: 330, vy: 0, kind: 'spread', ph: 1 });
  burst(690, 90, '#ff5d7a', 10, 120);
  if (kind === 'boss') enemies.push({ kind: 'boss', x: W / 2, y: 110, r: 46, hp: 41, maxhp: 80, vy: 0, ph: 1, fireT: 9 });
  if (kind === 'title') state.mode = 'title';
  draw();
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
if (SHOT) shotState(SHOT);
else requestAnimationFrame(frame);
