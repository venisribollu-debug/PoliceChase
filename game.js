/**
 * POLICE CHASE ESCAPE — game.js
 * Complete Three.js isometric browser game
 * ==========================================
 * Sections:
 *  1. Welcome screen logic
 *  2. Game state & constants
 *  3. Three.js scene setup
 *  4. Car builder helpers
 *  5. City / world builder
 *  6. Player car
 *  7. NPC civilian cars
 *  8. Police cars
 *  9. Particle system
 * 10. HUD updater
 * 11. Input handler
 * 12. Main game loop
 * 13. Game-over / restart
 */

'use strict';

/* ══════════════════════════════════════════════════
   1. WELCOME SCREEN LOGIC
══════════════════════════════════════════════════ */
(function welcomeScreen() {
  const usernameInput = document.getElementById('username');
  const ageInput      = document.getElementById('age');
  const startBtn      = document.getElementById('start-btn');
  const welcomeEl     = document.getElementById('welcome-screen');
  const gameContainer = document.getElementById('game-container');
  const playerNameHUD = document.getElementById('player-name-hud');

  function validate() {
    const uOk = usernameInput.value.trim().length >= 1;
    const aOk = ageInput.value >= 1 && ageInput.value <= 120;
    startBtn.disabled = !(uOk && aOk);
  }

  usernameInput.addEventListener('input', validate);
  ageInput.addEventListener('input', validate);

  startBtn.addEventListener('click', () => {
    if (startBtn.disabled) return;
    const profile = {
      username: usernameInput.value.trim(),
      age: parseInt(ageInput.value)
    };
    localStorage.setItem('pce_profile', JSON.stringify(profile));
    playerNameHUD.textContent = '▸ ' + profile.username.toUpperCase();

    // Fade out welcome screen
    welcomeEl.style.transition = 'opacity 0.6s';
    welcomeEl.style.opacity = '0';
    setTimeout(() => {
      welcomeEl.style.display = 'none';
      gameContainer.style.display = 'block';
      startGame();
    }, 600);
  });
})();


/* ══════════════════════════════════════════════════
   2. GAME STATE & CONSTANTS
══════════════════════════════════════════════════ */
const GS = {
  phase: 'freeroam',      // 'freeroam' | 'chase' | 'over'
  health: 100,
  maxHealth: 100,
  nitro: 100,
  maxNitro: 100,
  wantedStars: 0,
  score: 0,
  topSpeed: 0,
  frameCount: 0,
  sirenFlip: 0,
  playerSpeed: 0,
  paused: false,
};

const CFG = {
  /* Car physics */
  maxSpeed:       0.32,
  nitroSpeed:     0.58,
  accel:          0.012,
  decel:          0.018,
  friction:       0.88,
  turnSpeed:      0.045,
  handbrakeSlip:  0.72,
  /* World */
  roadWidth:      14,
  blockSize:      80,
  worldRadius:    400,
  /* Police */
  policeSpeed:    0.26,
  policeTurnSpeed:0.04,
  catchRadius:    3.5,
  /* NPC */
  npcCount:       10,
  policeCount:    3,
  /* Particles */
  sparkLife:      40,
};

// Key state
const KEYS = {
  up:false, down:false, left:false, right:false,
  space:false, shift:false
};


/* ══════════════════════════════════════════════════
   3. THREE.JS SCENE SETUP
══════════════════════════════════════════════════ */
let renderer, scene, camera, clock;

function initThree() {
  const canvas = document.getElementById('game-canvas');

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x05050f);

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x05050f, 0.008);

  clock = new THREE.Clock();

  // ─── ISOMETRIC CAMERA ───
  const aspect = window.innerWidth / window.innerHeight;
  const viewSize = 55;
  camera = new THREE.OrthographicCamera(
    -viewSize * aspect, viewSize * aspect,
     viewSize, -viewSize,
    0.1, 800
  );
  // Isometric angle: 45° horizontal, ~35.26° vertical
  camera.position.set(90, 90, 90);
  camera.lookAt(0, 0, 0);
  camera.zoom = 1.0;
  camera.updateProjectionMatrix();

  // ─── LIGHTS ───
  const ambient = new THREE.AmbientLight(0x111130, 1.5);
  scene.add(ambient);

  const dirLight = new THREE.DirectionalLight(0x8888ff, 1.2);
  dirLight.position.set(60, 100, 40);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  dirLight.shadow.camera.near = 0.5;
  dirLight.shadow.camera.far = 500;
  dirLight.shadow.camera.left = -200;
  dirLight.shadow.camera.right = 200;
  dirLight.shadow.camera.top = 200;
  dirLight.shadow.camera.bottom = -200;
  scene.add(dirLight);

  // Neon street glow
  const streetGlow = new THREE.PointLight(0x00ffe7, 0.8, 80);
  streetGlow.position.set(0, 8, 0);
  scene.add(streetGlow);

  window.addEventListener('resize', () => {
    const a = window.innerWidth / window.innerHeight;
    camera.left   = -viewSize * a;
    camera.right  =  viewSize * a;
    camera.top    =  viewSize;
    camera.bottom = -viewSize;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}


/* ══════════════════════════════════════════════════
   4. CAR BUILDER HELPERS
══════════════════════════════════════════════════ */

/**
 * Creates a simple low-poly car mesh.
 * @param {number} bodyColor  hex color
 * @param {number} roofColor  hex color
 * @param {boolean} isPolice  add light bar
 * @returns THREE.Group
 */
function buildCar(bodyColor, roofColor, isPolice = false) {
  const group = new THREE.Group();

  // Body
  const bodyGeo = new THREE.BoxGeometry(2.2, 0.9, 4.2);
  const bodyMat = new THREE.MeshLambertMaterial({ color: bodyColor });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.45;
  body.castShadow = true;
  group.add(body);

  // Cabin
  const cabGeo = new THREE.BoxGeometry(1.7, 0.75, 2.2);
  const cabMat = new THREE.MeshLambertMaterial({ color: roofColor });
  const cabin = new THREE.Mesh(cabGeo, cabMat);
  cabin.position.set(0, 1.18, -0.1);
  cabin.castShadow = true;
  group.add(cabin);

  // Windshield tint
  const windGeo = new THREE.BoxGeometry(1.65, 0.55, 0.08);
  const windMat = new THREE.MeshLambertMaterial({ color: 0x88ccff, transparent: true, opacity: 0.55 });
  const windF = new THREE.Mesh(windGeo, windMat);
  windF.position.set(0, 1.18, 1.01);
  group.add(windF);
  const windR = new THREE.Mesh(windGeo, windMat);
  windR.position.set(0, 1.18, -1.21);
  group.add(windR);

  // Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.28, 12);
  const wheelMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
  const rimMat   = new THREE.MeshLambertMaterial({ color: 0x888888 });

  const wheelPositions = [
    [ 1.25, 0, 1.3],
    [-1.25, 0, 1.3],
    [ 1.25, 0,-1.3],
    [-1.25, 0,-1.3],
  ];
  wheelPositions.forEach(([x,y,z]) => {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, wheelMat);
    tire.rotation.z = Math.PI / 2;
    wg.add(tire);
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.32, 8);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.z = Math.PI / 2;
    wg.add(rim);
    wg.position.set(x, y, z);
    group.add(wg);
  });

  // Headlights
  const hlGeo = new THREE.BoxGeometry(0.35, 0.22, 0.1);
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xffffcc });
  [-0.65, 0.65].forEach(x => {
    const hl = new THREE.Mesh(hlGeo, hlMat);
    hl.position.set(x, 0.55, 2.11);
    group.add(hl);
  });

  // Tail lights
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xff2200 });
  [-0.65, 0.65].forEach(x => {
    const tl = new THREE.Mesh(hlGeo, tlMat);
    tl.position.set(x, 0.55, -2.11);
    group.add(tl);
  });

  // Police light bar
  if (isPolice) {
    const barGeo = new THREE.BoxGeometry(1.4, 0.22, 0.6);
    const barMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
    const bar = new THREE.Mesh(barGeo, barMat);
    bar.position.set(0, 1.62, -0.1);
    group.add(bar);

    const lGeo = new THREE.BoxGeometry(0.35, 0.18, 0.35);
    const redL  = new THREE.Mesh(lGeo, new THREE.MeshBasicMaterial({ color: 0xff1111 }));
    const blueL = new THREE.Mesh(lGeo, new THREE.MeshBasicMaterial({ color: 0x1111ff }));
    redL.position.set(-0.35, 1.72, -0.1);
    blueL.position.set( 0.35, 1.72, -0.1);
    group.add(redL, blueL);
    group.userData.redLight  = redL;
    group.userData.blueLight = blueL;

    // Point lights for siren glow
    const pl1 = new THREE.PointLight(0xff1111, 0, 18);
    const pl2 = new THREE.PointLight(0x1111ff, 0, 18);
    pl1.position.set(-0.35, 2.5, -0.1);
    pl2.position.set( 0.35, 2.5, -0.1);
    group.add(pl1, pl2);
    group.userData.siren1 = pl1;
    group.userData.siren2 = pl2;
  }

  return group;
}


/* ══════════════════════════════════════════════════
   5. CITY / WORLD BUILDER
══════════════════════════════════════════════════ */

const worldObjects = []; // collidable building boxes
const tunnelObjects = []; // tunnel regions
let groundMesh;

function buildWorld() {
  // ─── GROUND / ROADS ───
  const groundGeo = new THREE.PlaneGeometry(1000, 1000);
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x111118 });
  groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  // Road grid — draw neon road lines
  buildRoads();

  // Buildings grid
  buildBuildings();

  // Tunnels
  buildTunnels();

  // Decorative street lights
  buildStreetLights();
}

function buildRoads() {
  const lineGeo = new THREE.PlaneGeometry(1000, 0.18);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x00ffe7, transparent: true, opacity: 0.18 });

  // Draw main roads every blockSize units
  for (let i = -200; i <= 200; i += CFG.blockSize) {
    // horizontal
    const h = new THREE.Mesh(lineGeo, lineMat);
    h.rotation.x = -Math.PI / 2;
    h.position.set(0, 0.02, i);
    scene.add(h);
    // vertical
    const v = new THREE.Mesh(lineGeo, lineMat);
    v.rotation.x = -Math.PI / 2;
    v.rotation.z = Math.PI / 2;
    v.position.set(i, 0.02, 0);
    scene.add(v);
  }

  // Road surface tint on main roads
  const roadMat = new THREE.MeshLambertMaterial({ color: 0x1a1a28 });
  for (let x = -200; x <= 200; x += CFG.blockSize) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(CFG.roadWidth, 1000), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(x, 0.01, 0);
    scene.add(road);
    const road2 = new THREE.Mesh(new THREE.PlaneGeometry(1000, CFG.roadWidth), roadMat);
    road2.rotation.x = -Math.PI / 2;
    road2.position.set(0, 0.01, x);
    scene.add(road2);
  }
}

// Neon color palette for buildings
const NEON_COLORS = [0x00ffe7, 0xff2d78, 0x1e90ff, 0xffe600, 0x9900ff, 0xff6600];

function buildBuildings() {
  const rng = seededRNG(42);
  const roadHalf = CFG.roadWidth / 2;
  const blockInner = CFG.blockSize - CFG.roadWidth;

  for (let gx = -2; gx <= 2; gx++) {
    for (let gz = -2; gz <= 2; gz++) {
      const cx = gx * CFG.blockSize;
      const cz = gz * CFG.blockSize;

      // Place several buildings per block
      const count = 2 + Math.floor(rng() * 3);
      for (let b = 0; b < count; b++) {
        const bw = 8 + rng() * 14;
        const bd = 8 + rng() * 14;
        const bh = 8 + rng() * 35;
        const ox = (rng() - 0.5) * (blockInner - bw - 2);
        const oz = (rng() - 0.5) * (blockInner - bd - 2);
        const bx = cx + ox;
        const bz = cz + oz;

        const color = NEON_COLORS[Math.floor(rng() * NEON_COLORS.length)];

        // Main building box
        const geo = new THREE.BoxGeometry(bw, bh, bd);
        const mat = new THREE.MeshLambertMaterial({
          color: 0x0d0d1e,
          emissive: color,
          emissiveIntensity: 0.06
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(bx, bh / 2, bz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);

        // Neon edge glow strip
        const stripGeo = new THREE.BoxGeometry(bw + 0.1, 0.2, bd + 0.1);
        const stripMat = new THREE.MeshBasicMaterial({ color });
        const strip = new THREE.Mesh(stripGeo, stripMat);
        strip.position.set(bx, bh + 0.1, bz);
        scene.add(strip);

        // Windows
        addWindows(bx, bh, bz, bw, bd, color, rng);

        // Store AABB for collision
        worldObjects.push({
          minX: bx - bw/2, maxX: bx + bw/2,
          minZ: bz - bd/2, maxZ: bz + bd/2
        });
      }
    }
  }
}

function addWindows(bx, bh, bz, bw, bd, color, rng) {
  const winMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6 });
  const winGeo = new THREE.PlaneGeometry(0.8, 1.0);
  const rows = Math.floor(bh / 3.5);
  const cols = Math.floor(bw / 2.5);

  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rng() < 0.35) continue; // dark windows
      const wx = bx - bw/2 + 1.2 + c * 2.5 + rng() * 0.3;
      const wy = 1.5 + r * 3.5;
      const win = new THREE.Mesh(winGeo, winMat);
      win.position.set(wx, wy, bz + bd/2 + 0.05);
      scene.add(win);
    }
  }
}

function buildTunnels() {
  // Two tunnels as hiding spots
  const tunnelDefs = [
    { x:  40, z:  0, len: 30, dir: 'x' },
    { x: -40, z: 80, len: 30, dir: 'z' },
  ];
  const tunnelMat = new THREE.MeshLambertMaterial({ color: 0x222230, side: THREE.BackSide });

  tunnelDefs.forEach(t => {
    const w = t.dir === 'x' ? t.len : CFG.roadWidth;
    const d = t.dir === 'z' ? t.len : CFG.roadWidth;
    const geo = new THREE.BoxGeometry(w, 6, d);
    const mesh = new THREE.Mesh(geo, tunnelMat);
    mesh.position.set(t.x, 3, t.z);
    scene.add(mesh);

    // Outer shell
    const shellGeo = new THREE.BoxGeometry(w + 2, 7, d + 2);
    const shellMat = new THREE.MeshLambertMaterial({ color: 0x1a1a2e });
    const shell = new THREE.Mesh(shellGeo, shellMat);
    shell.position.set(t.x, 3, t.z);
    scene.add(shell);

    // Neon trim
    const trimGeo = new THREE.EdgesGeometry(shellGeo);
    const trimMat = new THREE.LineBasicMaterial({ color: 0x00ffe7, linewidth: 2 });
    const trim = new THREE.LineSegments(trimGeo, trimMat);
    trim.position.set(t.x, 3, t.z);
    scene.add(trim);

    tunnelObjects.push({
      minX: t.x - w/2, maxX: t.x + w/2,
      minZ: t.z - d/2, maxZ: t.z + d/2
    });
  });
}

function buildStreetLights() {
  const rng = seededRNG(99);
  for (let x = -160; x <= 160; x += 20) {
    for (let z = -160; z <= 160; z += 20) {
      if (rng() < 0.6) continue;
      const poleGeo = new THREE.CylinderGeometry(0.12, 0.12, 8, 6);
      const poleMat = new THREE.MeshLambertMaterial({ color: 0x333344 });
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(x + CFG.roadWidth/2 + 1, 4, z);
      scene.add(pole);

      const lampColor = NEON_COLORS[Math.floor(rng() * NEON_COLORS.length)];
      const lampGeo = new THREE.SphereGeometry(0.4, 8, 8);
      const lampMat = new THREE.MeshBasicMaterial({ color: lampColor });
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(x + CFG.roadWidth/2 + 1, 8.5, z);
      scene.add(lamp);

      // Small point light
      const pl = new THREE.PointLight(lampColor, 0.5, 25);
      pl.position.set(x + CFG.roadWidth/2 + 1, 8.5, z);
      scene.add(pl);
    }
  }
}

// Seeded simple RNG
function seededRNG(seed) {
  let s = seed;
  return function() {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}


/* ══════════════════════════════════════════════════
   6. PLAYER CAR
══════════════════════════════════════════════════ */
const player = {
  mesh: null,
  pos: new THREE.Vector3(0, 0, 0),
  vel: new THREE.Vector3(0, 0, 0),
  angle: 0,        // radians, heading
  speed: 0,
  drifting: false,
  exhaustParticles: [],
};

function initPlayer() {
  player.mesh = buildCar(0xff2d78, 0x220011, false);
  player.mesh.position.set(0, 0, 0);
  scene.add(player.mesh);

  // Exhaust emitter marker
  player.exhaustPos = new THREE.Vector3();
}


/* ══════════════════════════════════════════════════
   7. NPC CIVILIAN CARS
══════════════════════════════════════════════════ */
const npcs = [];
const NPC_COLORS = [0x1e90ff, 0x00cc55, 0xffaa00, 0xcc44cc, 0x44cccc, 0xdd4400];

function spawnNPCs() {
  const rng = seededRNG(777);
  for (let i = 0; i < CFG.npcCount; i++) {
    const color = NPC_COLORS[i % NPC_COLORS.length];
    const mesh = buildCar(color, shadeColor(color, -40), false);
    const angle = rng() * Math.PI * 2;
    const spawnDist = 25 + rng() * 60;
    const px = Math.cos(angle) * spawnDist;
    const pz = Math.sin(angle) * spawnDist;
    mesh.position.set(px, 0, pz);

    const heading = rng() * Math.PI * 2;
    mesh.rotation.y = heading;

    scene.add(mesh);
    npcs.push({
      mesh,
      pos: new THREE.Vector3(px, 0, pz),
      angle: heading,
      speed: 0.06 + rng() * 0.09,
      alive: true,
      health: 100,
      turnTimer: 0,
      turnInterval: 60 + Math.floor(rng() * 120),
      turnDir: 1,
    });
  }
}

function updateNPCs(dt) {
  npcs.forEach(npc => {
    if (!npc.alive) return;

    npc.turnTimer++;
    if (npc.turnTimer > npc.turnInterval) {
      npc.turnTimer = 0;
      npc.turnInterval = 60 + Math.floor(Math.random() * 120);
      npc.turnDir = Math.random() < 0.5 ? -1 : 1;
    }

    // Gentle wandering
    npc.angle += npc.turnDir * 0.01;
    npc.pos.x += Math.sin(npc.angle) * npc.speed;
    npc.pos.z += Math.cos(npc.angle) * npc.speed;

    // Wrap around world
    if (Math.abs(npc.pos.x) > 200) npc.angle = Math.PI - npc.angle;
    if (Math.abs(npc.pos.z) > 200) npc.angle = -npc.angle;

    npc.mesh.position.set(npc.pos.x, 0, npc.pos.z);
    npc.mesh.rotation.y = npc.angle;
  });
}

function shadeColor(color, amount) {
  const r = Math.min(255, Math.max(0, ((color >> 16) & 0xff) + amount));
  const g = Math.min(255, Math.max(0, ((color >>  8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, ((color >>  0) & 0xff) + amount));
  return (r << 16) | (g << 8) | b;
}


/* ══════════════════════════════════════════════════
   8. POLICE CARS
══════════════════════════════════════════════════ */
const policeCars = [];
let policeSpawned = false;

function spawnPolice() {
  if (policeSpawned) return;
  policeSpawned = true;

  for (let i = 0; i < CFG.policeCount; i++) {
    const mesh = buildCar(0xffffff, 0x222222, true);
    // Spawn away from player
    const angle = (i / CFG.policeCount) * Math.PI * 2;
    const px = player.pos.x + Math.cos(angle) * 80;
    const pz = player.pos.z + Math.sin(angle) * 80;
    mesh.position.set(px, 0, pz);
    scene.add(mesh);

    policeCars.push({
      mesh,
      pos: new THREE.Vector3(px, 0, pz),
      angle: 0,
      speed: 0,
      alive: true,
    });
  }
}

function updatePolice(dt) {
  if (GS.phase !== 'chase') return;

  const sirenFlip = Math.floor(GS.frameCount / 10) % 2 === 0;

  policeCars.forEach((cop, idx) => {
    if (!cop.alive) return;

    // Chase player
    const dx = player.pos.x - cop.pos.x;
    const dz = player.pos.z - cop.pos.z;
    const dist = Math.sqrt(dx*dx + dz*dz);

    // Steer toward player
    const targetAngle = Math.atan2(dx, dz);
    let angleDiff = targetAngle - cop.angle;
    // Normalize
    while (angleDiff >  Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
    cop.angle += Math.sign(angleDiff) * Math.min(Math.abs(angleDiff), CFG.policeTurnSpeed);

    // Accelerate
    cop.speed = Math.min(CFG.policeSpeed, cop.speed + 0.008);

    cop.pos.x += Math.sin(cop.angle) * cop.speed;
    cop.pos.z += Math.cos(cop.angle) * cop.speed;

    cop.mesh.position.set(cop.pos.x, 0, cop.pos.z);
    cop.mesh.rotation.y = cop.angle;

    // Siren light animation
    const flipOffset = (idx % 2 === 0) ? sirenFlip : !sirenFlip;
    if (cop.mesh.userData.siren1) {
      cop.mesh.userData.siren1.intensity = flipOffset ? 2.5 : 0;
      cop.mesh.userData.siren2.intensity = flipOffset ? 0 : 2.5;
      cop.mesh.userData.redLight.material.color.setHex(flipOffset ? 0xff1111 : 0x440000);
      cop.mesh.userData.blueLight.material.color.setHex(flipOffset ? 0x0000aa : 0x1111ff);
    }

    // Catch check
    if (dist < CFG.catchRadius) {
      triggerGameOver('Caught by police!');
    }
  });
}


/* ══════════════════════════════════════════════════
   9. PARTICLE SYSTEM
══════════════════════════════════════════════════ */
const particles = [];

function spawnSparks(x, y, z, count = 12, color = 0xffaa00) {
  for (let i = 0; i < count; i++) {
    const geo = new THREE.SphereGeometry(0.12, 4, 4);
    const mat = new THREE.MeshBasicMaterial({ color });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + 0.5, z);
    scene.add(mesh);
    const vel = new THREE.Vector3(
      (Math.random()-0.5)*0.35,
      Math.random()*0.25 + 0.1,
      (Math.random()-0.5)*0.35
    );
    particles.push({ mesh, vel, life: CFG.sparkLife, maxLife: CFG.sparkLife, type: 'spark' });
  }
}

function spawnExhaust(x, y, z) {
  if (Math.random() > 0.4) return;
  const geo = new THREE.SphereGeometry(0.2, 4, 4);
  const mat = new THREE.MeshBasicMaterial({ color: 0x334466, transparent: true, opacity: 0.5 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y + 0.3, z);
  scene.add(mesh);
  const vel = new THREE.Vector3(
    (Math.random()-0.5)*0.04,
    Math.random()*0.04,
    (Math.random()-0.5)*0.04
  );
  particles.push({ mesh, vel, life: 25, maxLife: 25, type: 'exhaust' });
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life--;
    p.mesh.position.add(p.vel);
    if (p.type === 'spark') {
      p.vel.y -= 0.015; // gravity
      const s = p.life / p.maxLife;
      p.mesh.scale.setScalar(s);
    } else {
      p.mesh.material.opacity = (p.life / p.maxLife) * 0.5;
      const s = 1 + (1 - p.life / p.maxLife) * 1.5;
      p.mesh.scale.setScalar(s);
    }
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      particles.splice(i, 1);
    }
  }
}


/* ══════════════════════════════════════════════════
   10. HUD UPDATER
══════════════════════════════════════════════════ */
function updateHUD() {
  // Health
  const hp = GS.health / GS.maxHealth;
  document.getElementById('health-bar').style.width = (hp * 100) + '%';
  document.getElementById('health-val').textContent = Math.ceil(GS.health) + '%';

  // Nitro
  document.getElementById('nitro-bar').style.width = (GS.nitro / GS.maxNitro * 100) + '%';

  // Speed
  const kmh = Math.round(Math.abs(player.speed) * 350);
  document.getElementById('speed-val').textContent = kmh;
  if (kmh > GS.topSpeed) GS.topSpeed = kmh;

  // Score
  GS.score = Math.floor(GS.frameCount * 0.5 + kmh * 0.2);
  document.getElementById('score-val').textContent = GS.score;

  // Stars
  document.querySelectorAll('.star').forEach((s, i) => {
    s.classList.toggle('active', i < GS.wantedStars);
  });
}


/* ══════════════════════════════════════════════════
   11. INPUT HANDLER
══════════════════════════════════════════════════ */
function initInput() {
  const map = {
    ArrowUp:'up',    KeyW:'up',
    ArrowDown:'down',KeyS:'down',
    ArrowLeft:'left',KeyA:'left',
    ArrowRight:'right',KeyD:'right',
    Space:'space',   ShiftLeft:'shift', ShiftRight:'shift'
  };
  document.addEventListener('keydown', e => {
    if (map[e.code]) { KEYS[map[e.code]] = true; e.preventDefault(); }
  });
  document.addEventListener('keyup', e => {
    if (map[e.code]) { KEYS[map[e.code]] = false; }
  });
}


/* ══════════════════════════════════════════════════
   12. PLAYER PHYSICS UPDATE
══════════════════════════════════════════════════ */
function updatePlayer(dt) {
  if (GS.phase === 'over') return;

  const isNitro = KEYS.shift && GS.nitro > 0;
  const topSpeed = isNitro ? CFG.nitroSpeed : CFG.maxSpeed;

  // Nitro gauge
  if (isNitro) {
    GS.nitro = Math.max(0, GS.nitro - 1.2);
  } else {
    GS.nitro = Math.min(GS.maxNitro, GS.nitro + 0.3);
  }

  // Acceleration
  if (KEYS.up) {
    player.speed = Math.min(topSpeed, player.speed + CFG.accel);
  } else if (KEYS.down) {
    player.speed = Math.max(-CFG.maxSpeed * 0.5, player.speed - CFG.accel);
  } else {
    player.speed *= (1 - CFG.decel);
    if (Math.abs(player.speed) < 0.001) player.speed = 0;
  }

  // Handbrake
  if (KEYS.space) {
    player.speed *= CFG.handbrakeSlip;
    player.drifting = true;
  } else {
    player.drifting = false;
  }

  // Steering (only when moving)
  if (Math.abs(player.speed) > 0.005) {
    const steerSign = player.speed > 0 ? 1 : -1;
    if (KEYS.left)  player.angle += CFG.turnSpeed * steerSign;
    if (KEYS.right) player.angle -= CFG.turnSpeed * steerSign;
  }

  // Move
  const newX = player.pos.x + Math.sin(player.angle) * player.speed;
  const newZ = player.pos.z + Math.cos(player.angle) * player.speed;

  // Building collision
  let blocked = false;
  for (const b of worldObjects) {
    const margin = 1.5;
    if (newX + margin > b.minX && newX - margin < b.maxX &&
        newZ + margin > b.minZ && newZ - margin < b.maxZ) {
      blocked = true;
      break;
    }
  }

  if (!blocked) {
    player.pos.x = newX;
    player.pos.z = newZ;
  } else {
    // Bounce
    player.speed *= -0.3;
    spawnSparks(player.pos.x, 0, player.pos.z, 6, 0xffaaaa);
    damagePlayer(4);
  }

  // World boundary
  player.pos.x = Math.max(-195, Math.min(195, player.pos.x));
  player.pos.z = Math.max(-195, Math.min(195, player.pos.z));

  player.mesh.position.copy(player.pos);
  player.mesh.rotation.y = player.angle;

  // Exhaust
  const exhaustX = player.pos.x - Math.sin(player.angle) * 2.2;
  const exhaustZ = player.pos.z - Math.cos(player.angle) * 2.2;
  if (Math.abs(player.speed) > 0.03) {
    spawnExhaust(exhaustX, 0, exhaustZ);
  }

  // Check NPC collisions
  checkPlayerNPCCollisions();

  // Tunnel detection (hide from police)
  checkTunnelHiding();
}

function checkPlayerNPCCollisions() {
  npcs.forEach(npc => {
    if (!npc.alive) return;
    const dx = player.pos.x - npc.pos.x;
    const dz = player.pos.z - npc.pos.z;
    const dist = Math.sqrt(dx*dx + dz*dz);

    if (dist < 3.5) {
      // COLLISION!
      spawnSparks(
        (player.pos.x + npc.pos.x) / 2, 0.5,
        (player.pos.z + npc.pos.z) / 2,
        18, 0xff8800
      );

      // Push NPC away
      const pushForce = 0.8;
      npc.pos.x -= (dx / dist) * pushForce;
      npc.pos.z -= (dz / dist) * pushForce;
      player.speed *= -0.5;

      // Damage
      damagePlayer(8);
      npc.health -= 30;
      if (npc.health <= 0) {
        npc.alive = false;
        scene.remove(npc.mesh);
        spawnSparks(npc.pos.x, 0.5, npc.pos.z, 25, 0xff4400);
      }

      // TRIGGER CHASE on first collision
      if (GS.phase === 'freeroam') {
        triggerChase();
      }
    }
  });
}

// Hiding in a tunnel reduces police vision (fun mechanic)
let inTunnel = false;
function checkTunnelHiding() {
  inTunnel = false;
  tunnelObjects.forEach(t => {
    if (player.pos.x > t.minX && player.pos.x < t.maxX &&
        player.pos.z > t.minZ && player.pos.z < t.maxZ) {
      inTunnel = true;
    }
  });
}

function damagePlayer(amount) {
  GS.health = Math.max(0, GS.health - amount);
  if (GS.health <= 0) {
    triggerGameOver('Your car was destroyed!');
  }
}


/* ══════════════════════════════════════════════════
   CAMERA FOLLOW (isometric, smooth)
══════════════════════════════════════════════════ */
const camOffset = new THREE.Vector3(90, 90, 90);
const camTarget = new THREE.Vector3();

function updateCamera() {
  const target = player.pos.clone().add(camOffset);
  camera.position.lerp(target, 0.08);
  camTarget.lerp(player.pos, 0.08);
  camera.lookAt(camTarget);
}


/* ══════════════════════════════════════════════════
   SIREN FLASH OVERLAY
══════════════════════════════════════════════════ */
const sirenOverlay = document.getElementById('siren-overlay');
let sirenTimer = 0;

function updateSiren() {
  if (GS.phase !== 'chase') {
    sirenOverlay.className = '';
    return;
  }
  sirenTimer++;
  const beat = Math.floor(sirenTimer / 12) % 2;
  sirenOverlay.className = beat === 0 ? 'flash-red' : 'flash-blue';
}


/* ══════════════════════════════════════════════════
   TRIGGER CHASE
══════════════════════════════════════════════════ */
function triggerChase() {
  if (GS.phase === 'chase') return;
  GS.phase = 'chase';
  GS.wantedStars = 1;

  // Hide free roam msg immediately
  const freeMsg = document.getElementById('msg-freeroam');
  freeMsg.style.display = 'none';
  document.getElementById('msg-instruction').style.display = 'none';

  // Show dramatic chase message
  const chaseMsg = document.getElementById('msg-chase');
  chaseMsg.style.display = 'block';

  // Spawn police
  spawnPolice();

  // Remove chase message after 3.5s
  setTimeout(() => {
    chaseMsg.style.animation = 'msgFade 0.8s ease forwards';
    setTimeout(() => { chaseMsg.style.display = 'none'; }, 800);
  }, 3500);
}


/* ══════════════════════════════════════════════════
   GAME OVER
══════════════════════════════════════════════════ */
function triggerGameOver(reason) {
  if (GS.phase === 'over') return;
  GS.phase = 'over';

  const profile = JSON.parse(localStorage.getItem('pce_profile') || '{}');
  document.getElementById('go-reason').textContent = reason;
  document.getElementById('go-name').textContent   = (profile.username || '?').toUpperCase();
  document.getElementById('go-score').textContent  = GS.score;
  document.getElementById('go-speed').textContent  = GS.topSpeed + ' km/h';
  document.getElementById('game-over-screen').style.display = 'flex';
}

document.getElementById('restart-btn').addEventListener('click', () => {
  location.reload();
});


/* ══════════════════════════════════════════════════
   POPUP TIMER — free roam messages
══════════════════════════════════════════════════ */
function setupFreeRoamMessages() {
  const freeMsg  = document.getElementById('msg-freeroam');
  const floatMsg = document.getElementById('msg-instruction');

  // Hide free roam popup after 5s
  setTimeout(() => {
    freeMsg.classList.add('msg-fade-out');
    setTimeout(() => { freeMsg.style.display = 'none'; }, 800);
  }, 5000);

  // Hide floating tip after 12s
  setTimeout(() => {
    floatMsg.style.transition = 'opacity 1s';
    floatMsg.style.opacity = '0';
    setTimeout(() => { floatMsg.style.display = 'none'; }, 1000);
  }, 12000);
}


/* ══════════════════════════════════════════════════
   MAIN GAME LOOP
══════════════════════════════════════════════════ */
function gameLoop() {
  requestAnimationFrame(gameLoop);
  if (GS.phase === 'over') {
    renderer.render(scene, camera);
    return;
  }

  const dt = clock.getDelta();
  GS.frameCount++;

  updatePlayer(dt);
  updateNPCs(dt);
  updatePolice(dt);
  updateParticles();
  updateCamera();
  updateHUD();
  updateSiren();

  renderer.render(scene, camera);
}


/* ══════════════════════════════════════════════════
   START GAME — called after welcome screen
══════════════════════════════════════════════════ */
function startGame() {
  initThree();
  buildWorld();
  initPlayer();
  spawnNPCs();
  initInput();
  setupFreeRoamMessages();
  clock.start();
  gameLoop();
}