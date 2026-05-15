/**
 * POLICE CHASE ESCAPE — game.js  v2.0
 * Complete Three.js isometric browser game — UPGRADED
 * =====================================================
 * Sections:
 *  1.  Welcome screen logic
 *  2.  Game state & constants
 *  3.  Three.js scene setup
 *  4.  Car builder helpers
 *  5.  City / world builder
 *  6.  Player car & physics
 *  7.  NPC civilian cars (lane-aware AI)
 *  8.  Police cars (smart AI, roadblocks, backup)
 *  9.  Particle system (sparks, fire, smoke, skids)
 * 10.  HUD updater (minimap, wanted stars, score)
 * 11.  Input handler (keyboard + touch)
 * 12.  Main game loop
 * 13.  Game-over / restart
 * 14.  Sound system (Web Audio API)
 * 15.  Save system (localStorage)
 * 16.  Dynamic wanted system
 * 17.  Pickup items (repair, nitro)
 * 18.  Car damage system
 * 19.  Screen shake
 * 20.  Rain & weather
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

  // Load saved profile
  const saved = JSON.parse(localStorage.getItem('pce_profile') || '{}');
  if (saved.username) usernameInput.value = saved.username;
  if (saved.age)      ageInput.value = saved.age;

  function validate() {
    const uOk = usernameInput.value.trim().length >= 1;
    const aOk = ageInput.value >= 1 && ageInput.value <= 120;
    startBtn.disabled = !(uOk && aOk);
  }
  validate();

  usernameInput.addEventListener('input', validate);
  ageInput.addEventListener('input', validate);

  startBtn.addEventListener('click', () => {
    if (startBtn.disabled) return;
    const profile = {
      username: usernameInput.value.trim(),
      age: parseInt(ageInput.value),
      highScore: saved.highScore || 0
    };
    localStorage.setItem('pce_profile', JSON.stringify(profile));
    playerNameHUD.textContent = '▸ ' + profile.username.toUpperCase();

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
  phase: 'freeroam',    // 'freeroam' | 'chase' | 'over'
  health: 100,
  maxHealth: 100,
  nitro: 100,
  maxNitro: 100,
  wantedStars: 0,
  score: 0,
  money: 0,
  topSpeed: 0,
  frameCount: 0,
  sirenFlip: 0,
  playerSpeed: 0,
  paused: false,
  comboMultiplier: 1,
  comboTimer: 0,
  survivalTime: 0,
  inTunnel: false,
  screenShake: 0,
  shakeDecay: 0.85,
  // Wanted escalation timers
  wantedTimer: 0,
  wantedEscalateInterval: 600, // frames per star
  lastNPCHit: 0,
};

const CFG = {
  /* Car physics — improved */
  maxSpeed:        0.30,
  nitroSpeed:      0.55,
  accel:           0.010,
  decel:           0.022,
  friction:        0.90,
  turnSpeed:       0.048,
  turnSpeedLow:    0.065,   // tighter at low speed
  handbrakeSlip:   0.78,
  driftFriction:   0.80,
  /* World */
  roadWidth:       14,
  blockSize:       80,
  worldRadius:     400,
  /* Police — tiered */
  policeBaseSpeed:  0.22,
  policeMaxSpeed:   0.40,
  policeTurnSpeed:  0.055,
  catchRadius:      2.8,    // fairer catch radius
  backupInterval:   900,    // frames between backup spawns
  /* NPC */
  npcCount:         14,
  npcCollisionCooldown: 90,  // frames
  /* Particles */
  sparkLife:        45,
  maxParticles:     250,    // cap for performance
  /* Pickups */
  pickupRadius:     4.0,
};

const KEYS = {
  up:false, down:false, left:false, right:false,
  space:false, shift:false
};


/* ══════════════════════════════════════════════════
   3. THREE.JS SCENE SETUP
══════════════════════════════════════════════════ */
let renderer, scene, camera, clock;
let rainSystem = null;
let streetGlow;

function initThree() {
  const canvas = document.getElementById('game-canvas');

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); // perf: cap at 1.5
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x05050f);

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x05050f, 0.007);

  clock = new THREE.Clock();

  // ─── ISOMETRIC CAMERA ───
  const aspect = window.innerWidth / window.innerHeight;
  const viewSize = 55;
  camera = new THREE.OrthographicCamera(
    -viewSize * aspect, viewSize * aspect,
     viewSize, -viewSize,
    0.1, 800
  );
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
  dirLight.shadow.mapSize.set(1024, 1024); // perf: reduced from 2048
  dirLight.shadow.camera.near = 0.5;
  dirLight.shadow.camera.far = 500;
  dirLight.shadow.camera.left   = -200;
  dirLight.shadow.camera.right  =  200;
  dirLight.shadow.camera.top    =  200;
  dirLight.shadow.camera.bottom = -200;
  scene.add(dirLight);

  streetGlow = new THREE.PointLight(0x00ffe7, 0.8, 80);
  streetGlow.position.set(0, 8, 0);
  scene.add(streetGlow);

  // ─── RAIN ───
  buildRain();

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
 * Vehicle types: 'sedan', 'sports', 'truck', 'taxi', 'suv', 'police'
 */
function buildCar(bodyColor, roofColor, type = 'sedan') {
  const group = new THREE.Group();
  const isPolice = type === 'police' || type === 'suv';

  // Dimensions per type
  const dims = {
    sedan:  { bw:2.2, bh:0.9, bl:4.2, cw:1.7, ch:0.75, cl:2.2, cy:1.18 },
    sports: { bw:2.1, bh:0.7, bl:4.6, cw:1.6, ch:0.55, cl:2.0, cy:1.05 },
    truck:  { bw:2.5, bh:1.1, bl:5.5, cw:2.2, ch:0.9,  cl:1.8, cy:1.38 },
    taxi:   { bw:2.2, bh:0.9, bl:4.2, cw:1.7, ch:0.75, cl:2.2, cy:1.18 },
    suv:    { bw:2.4, bh:1.0, bl:4.8, cw:2.1, ch:0.85, cl:2.4, cy:1.28 },
    police: { bw:2.2, bh:0.9, bl:4.2, cw:1.7, ch:0.75, cl:2.2, cy:1.18 },
  }[type] || { bw:2.2, bh:0.9, bl:4.2, cw:1.7, ch:0.75, cl:2.2, cy:1.18 };

  // Body
  const bodyGeo = new THREE.BoxGeometry(dims.bw, dims.bh, dims.bl);
  const bodyMat = new THREE.MeshLambertMaterial({ color: bodyColor });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = dims.bh / 2;
  body.castShadow = true;
  group.add(body);

  // Cabin
  const cabGeo = new THREE.BoxGeometry(dims.cw, dims.ch, dims.cl);
  const cabMat = new THREE.MeshLambertMaterial({ color: roofColor });
  const cabin = new THREE.Mesh(cabGeo, cabMat);
  cabin.position.set(0, dims.cy, -0.1);
  cabin.castShadow = true;
  group.add(cabin);

  // Taxi sign
  if (type === 'taxi') {
    const signGeo = new THREE.BoxGeometry(0.8, 0.3, 0.8);
    const signMat = new THREE.MeshBasicMaterial({ color: 0xffee00 });
    const sign = new THREE.Mesh(signGeo, signMat);
    sign.position.set(0, dims.cy + dims.ch / 2 + 0.2, 0);
    group.add(sign);
  }

  // Windshields
  const windGeo = new THREE.BoxGeometry(dims.cw - 0.05, dims.ch - 0.2, 0.08);
  const windMat = new THREE.MeshLambertMaterial({ color: 0x88ccff, transparent: true, opacity: 0.55 });
  const windF = new THREE.Mesh(windGeo, windMat);
  windF.position.set(0, dims.cy, dims.cl / 2 + 0.01);
  group.add(windF);
  const windR = new THREE.Mesh(windGeo, windMat);
  windR.position.set(0, dims.cy, -dims.cl / 2 - 0.01);
  group.add(windR);

  // Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.30, 10);
  const wheelMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
  const rimMat   = new THREE.MeshLambertMaterial({ color: 0x888888 });
  const xOff = dims.bw / 2 + 0.05;
  const zOff = dims.bl / 2 - 1.1;

  [[ xOff, 0, zOff], [-xOff, 0, zOff],
   [ xOff, 0,-zOff], [-xOff, 0,-zOff]].forEach(([x,y,z]) => {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, wheelMat);
    tire.rotation.z = Math.PI / 2;
    wg.add(tire);
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.34, 8);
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
    hl.position.set(x, 0.55, dims.bl / 2 + 0.06);
    group.add(hl);
  });

  // Tail lights
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xff2200 });
  [-0.65, 0.65].forEach(x => {
    const tl = new THREE.Mesh(hlGeo, tlMat);
    tl.position.set(x, 0.55, -dims.bl / 2 - 0.06);
    group.add(tl);
  });

  // Sports car hood scoop
  if (type === 'sports') {
    const scoopGeo = new THREE.BoxGeometry(0.5, 0.15, 0.7);
    const scoopMat = new THREE.MeshLambertMaterial({ color: shadeColor(bodyColor, -30) });
    const scoop = new THREE.Mesh(scoopGeo, scoopMat);
    scoop.position.set(0, dims.bh + 0.06, 1.0);
    group.add(scoop);
  }

  // Police light bar
  if (isPolice) {
    const barGeo = new THREE.BoxGeometry(1.4, 0.22, 0.6);
    const barMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
    const bar = new THREE.Mesh(barGeo, barMat);
    bar.position.set(0, dims.cy + dims.ch / 2 + 0.1, -0.1);
    group.add(bar);

    const lGeo = new THREE.BoxGeometry(0.35, 0.18, 0.35);
    const redL  = new THREE.Mesh(lGeo, new THREE.MeshBasicMaterial({ color: 0xff1111 }));
    const blueL = new THREE.Mesh(lGeo, new THREE.MeshBasicMaterial({ color: 0x1111ff }));
    redL.position.set(-0.35,  dims.cy + dims.ch / 2 + 0.2, -0.1);
    blueL.position.set( 0.35, dims.cy + dims.ch / 2 + 0.2, -0.1);
    group.add(redL, blueL);
    group.userData.redLight  = redL;
    group.userData.blueLight = blueL;

    const pl1 = new THREE.PointLight(0xff1111, 0, 22);
    const pl2 = new THREE.PointLight(0x1111ff, 0, 22);
    pl1.position.set(-0.35, dims.cy + dims.ch + 0.8, -0.1);
    pl2.position.set( 0.35, dims.cy + dims.ch + 0.8, -0.1);
    group.add(pl1, pl2);
    group.userData.siren1 = pl1;
    group.userData.siren2 = pl2;
  }

  // Store bounding radius for fast collision
  group.userData.boundRadius = Math.max(dims.bw, dims.bl) / 2;

  return group;
}


/* ══════════════════════════════════════════════════
   5. CITY / WORLD BUILDER
══════════════════════════════════════════════════ */

const worldObjects  = []; // collidable building AABBs
const tunnelObjects = []; // tunnel regions
const roadSegments  = []; // road center lines for NPC lane guidance
const pickups       = []; // repair / nitro pickups
let groundMesh;

function buildWorld() {
  // Ground
  const groundGeo = new THREE.PlaneGeometry(1200, 1200);
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x0d0d18 });
  groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  buildRoads();
  buildBuildings();
  buildTunnels();
  buildStreetLights();
  buildTrafficLights();
  buildPickups();
}

function buildRoads() {
  const roadMat  = new THREE.MeshLambertMaterial({ color: 0x1a1a28 });
  const lineMat  = new THREE.MeshBasicMaterial({ color: 0x00ffe7, transparent: true, opacity: 0.18 });
  const dashMat  = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12 });

  for (let i = -240; i <= 240; i += CFG.blockSize) {
    // Road surface bands
    const hRoad = new THREE.Mesh(new THREE.PlaneGeometry(1200, CFG.roadWidth), roadMat);
    hRoad.rotation.x = -Math.PI / 2;
    hRoad.position.set(0, 0.01, i);
    scene.add(hRoad);

    const vRoad = new THREE.Mesh(new THREE.PlaneGeometry(CFG.roadWidth, 1200), roadMat);
    vRoad.rotation.x = -Math.PI / 2;
    vRoad.position.set(i, 0.01, 0);
    scene.add(vRoad);

    // Neon edge lines
    const hLine = new THREE.Mesh(new THREE.PlaneGeometry(1200, 0.18), lineMat);
    hLine.rotation.x = -Math.PI / 2;
    hLine.position.set(0, 0.03, i);
    scene.add(hLine);

    const vLine = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 1200), lineMat);
    vLine.rotation.x = -Math.PI / 2;
    vLine.position.set(i, 0.03, 0);
    scene.add(vLine);

    // Center dashes
    for (let j = -240; j <= 240; j += 8) {
      const hDash = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.22), dashMat);
      hDash.rotation.x = -Math.PI / 2;
      hDash.position.set(j, 0.025, i);
      scene.add(hDash);

      const vDash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 4), dashMat);
      vDash.rotation.x = -Math.PI / 2;
      vDash.position.set(i, 0.025, j);
      scene.add(vDash);
    }

    // Road segments for NPC guidance
    roadSegments.push({ axis: 'z', coord: i }); // horizontal road at z=i
    roadSegments.push({ axis: 'x', coord: i }); // vertical road at x=i
  }
}

const NEON_COLORS = [0x00ffe7, 0xff2d78, 0x1e90ff, 0xffe600, 0x9900ff, 0xff6600];

function buildBuildings() {
  const rng = seededRNG(42);
  const roadHalf  = CFG.roadWidth / 2;
  const blockInner = CFG.blockSize - CFG.roadWidth;

  for (let gx = -3; gx <= 3; gx++) {
    for (let gz = -3; gz <= 3; gz++) {
      const cx = gx * CFG.blockSize;
      const cz = gz * CFG.blockSize;

      const count = 2 + Math.floor(rng() * 3);
      for (let b = 0; b < count; b++) {
        const bw = 8  + rng() * 16;
        const bd = 8  + rng() * 16;
        const bh = 10 + rng() * 40;
        const ox = (rng() - 0.5) * (blockInner - bw - 3);
        const oz = (rng() - 0.5) * (blockInner - bd - 3);
        const bx = cx + ox;
        const bz = cz + oz;

        const color = NEON_COLORS[Math.floor(rng() * NEON_COLORS.length)];

        // Main building
        const geo = new THREE.BoxGeometry(bw, bh, bd);
        const mat = new THREE.MeshLambertMaterial({
          color: 0x0d0d1e,
          emissive: color,
          emissiveIntensity: 0.06
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(bx, bh / 2, bz);
        mesh.castShadow  = true;
        mesh.receiveShadow = true;
        scene.add(mesh);

        // Neon rooftop strip
        const stripGeo = new THREE.BoxGeometry(bw + 0.12, 0.22, bd + 0.12);
        const strip = new THREE.Mesh(stripGeo, new THREE.MeshBasicMaterial({ color }));
        strip.position.set(bx, bh + 0.12, bz);
        scene.add(strip);

        // Rooftop point light (every other building)
        if (b % 2 === 0) {
          const roofLight = new THREE.PointLight(color, 0.6, 30);
          roofLight.position.set(bx, bh + 2, bz);
          scene.add(roofLight);
        }

        addWindows(bx, bh, bz, bw, bd, color, rng);

        // Collision AABB
        worldObjects.push({
          minX: bx - bw/2, maxX: bx + bw/2,
          minZ: bz - bd/2, maxZ: bz + bd/2,
          cx: bx, cz: bz
        });
      }
    }
  }
}

function addWindows(bx, bh, bz, bw, bd, color, rng) {
  const winMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.65 });
  const winGeo = new THREE.PlaneGeometry(0.8, 1.0);
  const rows = Math.floor(bh / 3.5);
  const cols = Math.floor(bw / 2.5);

  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rng() < 0.38) continue;
      const wx = bx - bw/2 + 1.2 + c * 2.5;
      const wy = 1.5 + r * 3.5;
      const win = new THREE.Mesh(winGeo, winMat);
      win.position.set(wx, wy, bz + bd/2 + 0.06);
      scene.add(win);
    }
  }
}

function buildTunnels() {
  const tunnelDefs = [
    { x:  40, z:   0, len: 30, dir: 'x' },
    { x: -40, z:  80, len: 30, dir: 'z' },
    { x: 120, z: -80, len: 28, dir: 'z' },
  ];
  const tunnelMat = new THREE.MeshLambertMaterial({ color: 0x222230, side: THREE.BackSide });

  tunnelDefs.forEach(t => {
    const w = t.dir === 'x' ? t.len : CFG.roadWidth;
    const d = t.dir === 'z' ? t.len : CFG.roadWidth;
    const geo  = new THREE.BoxGeometry(w, 6, d);
    const mesh = new THREE.Mesh(geo, tunnelMat);
    mesh.position.set(t.x, 3, t.z);
    scene.add(mesh);

    const shellGeo = new THREE.BoxGeometry(w + 2, 7, d + 2);
    const shell = new THREE.Mesh(shellGeo, new THREE.MeshLambertMaterial({ color: 0x1a1a2e }));
    shell.position.set(t.x, 3, t.z);
    scene.add(shell);

    const trimGeo = new THREE.EdgesGeometry(shellGeo);
    const trim = new THREE.LineSegments(trimGeo, new THREE.LineBasicMaterial({ color: 0x00ffe7 }));
    trim.position.set(t.x, 3, t.z);
    scene.add(trim);

    tunnelObjects.push({ minX: t.x - w/2, maxX: t.x + w/2, minZ: t.z - d/2, maxZ: t.z + d/2 });
  });
}

function buildStreetLights() {
  const rng = seededRNG(99);
  for (let x = -200; x <= 200; x += 20) {
    for (let z = -200; z <= 200; z += 20) {
      if (rng() < 0.6) continue;
      const poleGeo = new THREE.CylinderGeometry(0.12, 0.12, 8, 6);
      const pole = new THREE.Mesh(poleGeo, new THREE.MeshLambertMaterial({ color: 0x333344 }));
      pole.position.set(x + CFG.roadWidth/2 + 1.2, 4, z);
      scene.add(pole);

      const lampColor = NEON_COLORS[Math.floor(rng() * NEON_COLORS.length)];
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.4, 6, 6),
        new THREE.MeshBasicMaterial({ color: lampColor })
      );
      lamp.position.set(x + CFG.roadWidth/2 + 1.2, 8.6, z);
      scene.add(lamp);

      const pl = new THREE.PointLight(lampColor, 0.45, 22);
      pl.position.copy(lamp.position);
      scene.add(pl);
    }
  }
}

function buildTrafficLights() {
  // Simplified traffic lights at major intersections
  const positions = [
    [40, 40], [-40, 40], [40, -40], [-40, -40],
    [80, 0], [-80, 0], [0, 80], [0, -80]
  ];
  positions.forEach(([x, z]) => {
    const poleGeo = new THREE.CylinderGeometry(0.1, 0.1, 5, 6);
    const pole = new THREE.Mesh(poleGeo, new THREE.MeshLambertMaterial({ color: 0x222233 }));
    pole.position.set(x, 2.5, z);
    scene.add(pole);

    const boxGeo = new THREE.BoxGeometry(0.7, 1.8, 0.4);
    const box = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0x111122 }));
    box.position.set(x, 5.2, z);
    scene.add(box);

    const redGeo = new THREE.SphereGeometry(0.22, 6, 6);
    const red  = new THREE.Mesh(redGeo, new THREE.MeshBasicMaterial({ color: 0xff2200 }));
    const green = new THREE.Mesh(redGeo, new THREE.MeshBasicMaterial({ color: 0x00ff44 }));
    red.position.set(x, 5.7, z + 0.22);
    green.position.set(x, 4.8, z + 0.22);
    scene.add(red, green);
  });
}

function buildPickups() {
  // Repair pickups (green cross)
  const repairPositions = [
    [30, 30], [-30, -30], [60, -60], [-60, 60],
    [100, 100], [-100, -100]
  ];
  repairPositions.forEach(([x, z]) => {
    spawnPickup(x, z, 'repair');
  });

  // Nitro pickups (cyan bolt)
  const nitroPositions = [
    [0, 50], [50, 0], [-50, 0], [0, -50],
    [80, 80], [-80, -80]
  ];
  nitroPositions.forEach(([x, z]) => {
    spawnPickup(x, z, 'nitro');
  });
}

function spawnPickup(x, z, type) {
  const color = type === 'repair' ? 0x00ff88 : 0x00ffff;
  const geo = new THREE.BoxGeometry(1.5, 1.5, 1.5);
  const mat = new THREE.MeshBasicMaterial({ color, wireframe: true });
  const mesh = new THREE.Mesh(geo, mat);

  const solidGeo = new THREE.BoxGeometry(0.8, 0.8, 0.8);
  const solidMat = new THREE.MeshBasicMaterial({ color });
  const inner = new THREE.Mesh(solidGeo, solidMat);
  mesh.add(inner);

  mesh.position.set(x, 1.5, z);
  scene.add(mesh);
  pickups.push({ mesh, type, pos: new THREE.Vector3(x, 1.5, z), active: true });
}

function updatePickups() {
  pickups.forEach(p => {
    if (!p.active) return;
    p.mesh.rotation.y += 0.04;
    p.mesh.position.y = 1.5 + Math.sin(GS.frameCount * 0.06) * 0.3;

    const dx = player.pos.x - p.pos.x;
    const dz = player.pos.z - p.pos.z;
    const dist = Math.sqrt(dx*dx + dz*dz);

    if (dist < CFG.pickupRadius) {
      p.active = false;
      scene.remove(p.mesh);
      if (p.type === 'repair') {
        GS.health = Math.min(GS.maxHealth, GS.health + 35);
        showFloatingText('+REPAIR', p.pos, 0x00ff88);
        soundManager.play('pickup');
      } else {
        GS.nitro = GS.maxNitro;
        showFloatingText('+NITRO', p.pos, 0x00ffff);
        soundManager.play('pickup');
      }
      // Respawn after delay
      setTimeout(() => {
        if (GS.phase !== 'over') {
          p.active = true;
          p.mesh.position.copy(p.pos);
          scene.add(p.mesh);
        }
      }, 20000);
    }
  });
}

// Floating text effect (DOM-based)
const floatingTexts = [];
function showFloatingText(text, worldPos, color) {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText = `
    position:fixed; font-family:'Orbitron',monospace; font-size:1.1rem;
    color:#${color.toString(16).padStart(6,'0')};
    text-shadow:0 0 8px currentColor; pointer-events:none;
    font-weight:700; z-index:100; transition:all 1.2s ease-out;
  `;
  document.body.appendChild(el);

  // Position near center for simplicity
  el.style.left = (window.innerWidth / 2 + Math.random()*60 - 30) + 'px';
  el.style.top  = (window.innerHeight / 2 - 40) + 'px';

  setTimeout(() => {
    el.style.transform = 'translateY(-60px)';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 1200);
  }, 50);
}

function seededRNG(seed) {
  let s = seed;
  return function() {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}


/* ══════════════════════════════════════════════════
   6. PLAYER CAR & PHYSICS
══════════════════════════════════════════════════ */
const player = {
  mesh: null,
  pos: new THREE.Vector3(0, 0, 0),
  vel: new THREE.Vector3(0, 0, 0),
  angle: 0,
  speed: 0,
  lateralVel: 0,   // drift/slide
  drifting: false,
  damage: 0,       // visual damage level 0-100
  wheelAngle: 0,   // for wheel spin animation
  nitroActive: false,
};

function initPlayer() {
  player.mesh = buildCar(0xff2d78, 0x220011, 'sports');
  player.mesh.position.set(0, 0, 0);
  scene.add(player.mesh);
}

/**
 * Improved physics — realistic car feel with drift, lateral momentum
 */
function updatePlayer(dt) {
  if (GS.phase === 'over') return;

  const isNitro = KEYS.shift && GS.nitro > 0;
  const topSpeed = isNitro ? CFG.nitroSpeed : CFG.maxSpeed;
  player.nitroActive = isNitro;

  // Nitro gauge
  if (isNitro) {
    GS.nitro = Math.max(0, GS.nitro - 1.0);
    // Nitro exhaust sparks
    if (GS.frameCount % 3 === 0) {
      const ex = player.pos.x - Math.sin(player.angle) * 2.4;
      const ez = player.pos.z - Math.cos(player.angle) * 2.4;
      spawnSparks(ex, 0.3, ez, 4, 0x00ffff);
    }
  } else {
    GS.nitro = Math.min(GS.maxNitro, GS.nitro + 0.28);
  }

  // Acceleration / braking
  const accelInput = KEYS.up ? 1 : (KEYS.down ? -1 : 0);
  if (accelInput !== 0) {
    const targetSpeed = accelInput * topSpeed;
    player.speed += (targetSpeed - player.speed) * (accelInput > 0 ? CFG.accel / CFG.maxSpeed : CFG.decel / CFG.maxSpeed);
  } else {
    player.speed *= (1 - CFG.decel);
    if (Math.abs(player.speed) < 0.001) player.speed = 0;
  }

  // Handbrake / drift
  const handbrake = KEYS.space;
  if (handbrake) {
    player.speed *= CFG.handbrakeSlip;
    player.drifting = true;
    // Lateral drift accumulates
    if (KEYS.left)  player.lateralVel -= 0.008;
    if (KEYS.right) player.lateralVel += 0.008;
  } else {
    player.drifting = false;
    player.lateralVel *= 0.82; // lateral friction
  }

  // Speed-dependent steering (tighter at low speed, wider at high speed)
  const speedFactor = Math.min(1.0, Math.abs(player.speed) / CFG.maxSpeed);
  const steer = CFG.turnSpeedLow * (1 - speedFactor * 0.4);

  if (Math.abs(player.speed) > 0.004) {
    const steerSign = player.speed > 0 ? 1 : -1;
    if (KEYS.left)  player.angle += steer * steerSign;
    if (KEYS.right) player.angle -= steer * steerSign;
  }

  // Move along heading + lateral drift
  const forwardX = Math.sin(player.angle) * player.speed;
  const forwardZ = Math.cos(player.angle) * player.speed;
  const lateralX = Math.cos(player.angle) * player.lateralVel;
  const lateralZ = -Math.sin(player.angle) * player.lateralVel;

  const newX = player.pos.x + forwardX + lateralX;
  const newZ = player.pos.z + forwardZ + lateralZ;

  // Building collision with push-out
  const margin = 1.8;
  let collidedBuilding = false;
  for (const b of worldObjects) {
    if (newX + margin > b.minX && newX - margin < b.maxX &&
        newZ + margin > b.minZ && newZ - margin < b.maxZ) {
      collidedBuilding = true;
      // Reflect speed
      const impactSpeed = Math.abs(player.speed);
      player.speed *= -0.25;
      player.lateralVel *= -0.2;

      if (impactSpeed > 0.05) {
        spawnSparks(player.pos.x, 0, player.pos.z, 8, 0xffaaaa);
        screenShake(impactSpeed * 8);
        damagePlayer(Math.floor(impactSpeed * 25));
        soundManager.play('crash');
      }
      break;
    }
  }

  if (!collidedBuilding) {
    player.pos.x = newX;
    player.pos.z = newZ;
  }

  // World boundary with soft bounce
  if (Math.abs(player.pos.x) > 235) {
    player.pos.x = Math.sign(player.pos.x) * 235;
    player.speed *= -0.3;
  }
  if (Math.abs(player.pos.z) > 235) {
    player.pos.z = Math.sign(player.pos.z) * 235;
    player.speed *= -0.3;
  }

  player.mesh.position.copy(player.pos);
  player.mesh.rotation.y = player.angle;

  // Wheel spin (approximate)
  player.wheelAngle += player.speed * 8;

  // Exhaust smoke
  if (Math.abs(player.speed) > 0.02) {
    const ex = player.pos.x - Math.sin(player.angle) * 2.4;
    const ez = player.pos.z - Math.cos(player.angle) * 2.4;
    if (GS.frameCount % 2 === 0) spawnExhaust(ex, 0, ez);
  }

  // Drift skid marks
  if (player.drifting && Math.abs(player.speed) > 0.05) {
    if (GS.frameCount % 3 === 0) {
      spawnSkidMark(player.pos.x, player.pos.z);
    }
  }

  // NPC collisions
  checkPlayerNPCCollisions();

  // Tunnel hiding
  checkTunnelHiding();

  // Pickup check
  updatePickups();

  // Wanted escalation during chase
  if (GS.phase === 'chase') {
    GS.wantedTimer++;
    if (GS.wantedTimer >= GS.wantedEscalateInterval && GS.wantedStars < 5) {
      GS.wantedTimer = 0;
      GS.wantedStars++;
      escalateWanted();
    }
    GS.survivalTime++;
    GS.score = Math.floor(GS.survivalTime * 0.8 + Math.abs(player.speed) * 200);
  }

  // Apply screen shake decay
  GS.screenShake *= GS.shakeDecay;
}

/**
 * NPC collision — proper cooldown to prevent spam
 */
function checkPlayerNPCCollisions() {
  const now = GS.frameCount;
  npcs.forEach(npc => {
    if (!npc.alive) return;
    // Per-NPC cooldown
    if (now - npc.lastCollisionFrame < CFG.npcCollisionCooldown) return;

    const dx = player.pos.x - npc.pos.x;
    const dz = player.pos.z - npc.pos.z;
    const distSq = dx*dx + dz*dz;
    const collideRadius = 3.2;

    if (distSq < collideRadius * collideRadius) {
      npc.lastCollisionFrame = now;
      const dist = Math.sqrt(distSq);

      // Mid-point spark
      spawnSparks(
        (player.pos.x + npc.pos.x) / 2, 0.5,
        (player.pos.z + npc.pos.z) / 2,
        12, 0xff8800
      );

      // Push NPC away
      const pushForce = 1.2;
      npc.pos.x -= (dx / dist) * pushForce;
      npc.pos.z -= (dz / dist) * pushForce;
      npc.speed *= -0.3;

      // Relative impact speed
      const impact = Math.abs(player.speed) + npc.speed;
      player.speed *= -0.4;
      player.lateralVel += (dx / dist) * 0.15;

      const dmg = Math.floor(impact * 18);
      damagePlayer(dmg);
      npc.health -= Math.floor(impact * 22);
      screenShake(impact * 6);
      soundManager.play('crash');

      if (npc.health <= 0) {
        npc.alive = false;
        scene.remove(npc.mesh);
        spawnExplosion(npc.pos.x, npc.pos.z);
        GS.money += 50;
        showFloatingText('+$50', npc.pos, 0xffee00);
      }

      if (GS.phase === 'freeroam') triggerChase();
      else if (GS.wantedStars < 3) {
        GS.wantedStars = Math.min(5, GS.wantedStars + 1);
        escalateWanted();
      }
    }
  });
}

let inTunnel = false;
function checkTunnelHiding() {
  inTunnel = false;
  for (const t of tunnelObjects) {
    if (player.pos.x > t.minX && player.pos.x < t.maxX &&
        player.pos.z > t.minZ && player.pos.z < t.maxZ) {
      inTunnel = true;
      break;
    }
  }
  GS.inTunnel = inTunnel;
}

function damagePlayer(amount) {
  if (amount <= 0) return;
  GS.health = Math.max(0, GS.health - amount);
  player.damage = Math.min(100, player.damage + amount);
  if (GS.health <= 0) triggerGameOver('Your car was destroyed!');
}

function screenShake(amount) {
  GS.screenShake = Math.min(12, GS.screenShake + amount);
}


/* ══════════════════════════════════════════════════
   7. NPC CIVILIAN CARS — Lane-aware AI
══════════════════════════════════════════════════ */
const npcs = [];
const NPC_COLORS = [0x1e90ff, 0x00cc55, 0xffaa00, 0xcc44cc, 0x44cccc, 0xdd4400, 0xffffff, 0xff6699];
const NPC_TYPES  = ['sedan', 'truck', 'sports', 'taxi', 'sedan', 'sedan'];

function spawnNPCs() {
  const rng = seededRNG(777);
  for (let i = 0; i < CFG.npcCount; i++) {
    const color = NPC_COLORS[i % NPC_COLORS.length];
    const type  = NPC_TYPES[i % NPC_TYPES.length];
    const mesh = buildCar(color, shadeColor(color, -40), type);

    // Spawn on a road
    const onX = rng() < 0.5;
    const roadCoord = (Math.floor(rng() * 7) - 3) * CFG.blockSize;
    const perp = (rng() - 0.5) * 4;
    const dist = 30 + rng() * 80;

    let px, pz, heading;
    if (onX) {
      px = roadCoord + perp;
      pz = (rng() < 0.5 ? 1 : -1) * dist;
      heading = rng() < 0.5 ? 0 : Math.PI;
    } else {
      px = (rng() < 0.5 ? 1 : -1) * dist;
      pz = roadCoord + perp;
      heading = rng() < 0.5 ? Math.PI / 2 : -Math.PI / 2;
    }

    mesh.position.set(px, 0, pz);
    mesh.rotation.y = heading;
    scene.add(mesh);

    npcs.push({
      mesh, type,
      pos: new THREE.Vector3(px, 0, pz),
      angle: heading,
      speed: 0.05 + rng() * 0.08,
      maxSpeed: 0.05 + rng() * 0.08,
      alive: true,
      health: 100,
      // Collision cooldown
      lastCollisionFrame: -999,
      // Lane following
      laneAxis: onX ? 'x' : 'z',
      laneCoord: roadCoord,
      // Turning
      turnTimer: 0,
      turnInterval: 80 + Math.floor(rng() * 180),
      panicTimer: 0,
    });
  }
}

function updateNPCs(dt) {
  npcs.forEach(npc => {
    if (!npc.alive) return;

    // Panic: flee from player if close
    const pdx = player.pos.x - npc.pos.x;
    const pdz = player.pos.z - npc.pos.z;
    const playerDist = Math.sqrt(pdx*pdx + pdz*pdz);

    if (playerDist < 20 && GS.phase === 'chase') {
      // Flee
      npc.panicTimer = 60;
      const fleeAngle = Math.atan2(-pdx, -pdz);
      let diff = fleeAngle - npc.angle;
      while (diff > Math.PI)  diff -= Math.PI*2;
      while (diff < -Math.PI) diff += Math.PI*2;
      npc.angle += Math.sign(diff) * Math.min(Math.abs(diff), 0.05);
    } else if (npc.panicTimer > 0) {
      npc.panicTimer--;
    }

    // Lane-following: steer back toward road lane
    if (npc.panicTimer === 0) {
      npc.turnTimer++;
      if (npc.turnTimer > npc.turnInterval) {
        npc.turnTimer = 0;
        npc.turnInterval = 80 + Math.floor(Math.random() * 180);
        // Choose nearest road
        const bestRoad = nearestRoad(npc.pos);
        npc.angle = bestRoad.heading + (Math.random() - 0.5) * 0.2;
      }
    }

    // Building avoidance
    const lookAhead = 5;
    const probeX = npc.pos.x + Math.sin(npc.angle) * lookAhead;
    const probeZ = npc.pos.z + Math.cos(npc.angle) * lookAhead;
    let avoidBuilding = false;
    for (const b of worldObjects) {
      if (probeX + 2 > b.minX && probeX - 2 < b.maxX &&
          probeZ + 2 > b.minZ && probeZ - 2 < b.maxZ) {
        npc.angle += 0.08 + Math.random() * 0.05;
        avoidBuilding = true;
        break;
      }
    }

    // NPC–NPC avoidance (only check nearby)
    if (!avoidBuilding && GS.frameCount % 3 === 0) {
      for (const other of npcs) {
        if (other === npc || !other.alive) continue;
        const ex = other.pos.x - npc.pos.x;
        const ez = other.pos.z - npc.pos.z;
        if (ex*ex + ez*ez < 36) {
          npc.angle -= 0.06;
          break;
        }
      }
    }

    const moveSpeed = npc.panicTimer > 0 ? npc.maxSpeed * 1.4 : npc.maxSpeed;
    npc.pos.x += Math.sin(npc.angle) * moveSpeed;
    npc.pos.z += Math.cos(npc.angle) * moveSpeed;

    // World wrap
    if (npc.pos.x >  230) { npc.pos.x =  230; npc.angle = Math.PI - npc.angle; }
    if (npc.pos.x < -230) { npc.pos.x = -230; npc.angle = Math.PI - npc.angle; }
    if (npc.pos.z >  230) { npc.pos.z =  230; npc.angle = -npc.angle; }
    if (npc.pos.z < -230) { npc.pos.z = -230; npc.angle = -npc.angle; }

    npc.mesh.position.set(npc.pos.x, 0, npc.pos.z);
    npc.mesh.rotation.y = npc.angle;
  });
}

// Find nearest road heading for an NPC position
function nearestRoad(pos) {
  let bestDist = Infinity;
  let bestHeading = 0;
  for (const seg of roadSegments) {
    if (seg.axis === 'z') {
      // Horizontal road at z = seg.coord
      const d = Math.abs(pos.z - seg.coord);
      if (d < bestDist) { bestDist = d; bestHeading = Math.PI / 2; }
    } else {
      // Vertical road at x = seg.coord
      const d = Math.abs(pos.x - seg.coord);
      if (d < bestDist) { bestDist = d; bestHeading = 0; }
    }
  }
  return { heading: bestHeading };
}

function shadeColor(color, amount) {
  const r = Math.min(255, Math.max(0, ((color >> 16) & 0xff) + amount));
  const g = Math.min(255, Math.max(0, ((color >>  8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, ((color >>  0) & 0xff) + amount));
  return (r << 16) | (g << 8) | b;
}


/* ══════════════════════════════════════════════════
   8. POLICE CARS — Smart AI, roadblocks, backup
══════════════════════════════════════════════════ */
const policeCars   = [];
let policeSpawned  = false;
let backupTimer    = 0;
let roadblockTimer = 0;

function spawnPolice(count = 2, difficulty = 1) {
  for (let i = 0; i < count; i++) {
    const isHeavy = difficulty >= 3 && i % 2 === 0;
    const type  = isHeavy ? 'suv' : 'police';
    const color = isHeavy ? 0x333333 : 0xfafafa;
    const mesh  = buildCar(color, 0x111111, type);

    const angle = Math.random() * Math.PI * 2;
    const dist  = 70 + Math.random() * 60;
    const px = player.pos.x + Math.cos(angle) * dist;
    const pz = player.pos.z + Math.sin(angle) * dist;
    mesh.position.set(px, 0, pz);
    scene.add(mesh);

    const spd = CFG.policeBaseSpeed + (difficulty - 1) * 0.04;

    policeCars.push({
      mesh, type,
      pos: new THREE.Vector3(px, 0, pz),
      angle: 0,
      speed: 0,
      maxSpeed: Math.min(spd, CFG.policeMaxSpeed),
      alive: true,
      difficulty,
      behavior: 'chase',    // 'chase' | 'flank' | 'roadblock'
      flankOffset: (i % 2 === 0 ? 1 : -1) * (12 + Math.random() * 8),
      stuckTimer: 0,
      lastPos: new THREE.Vector3(px, 0, pz),
    });
  }
}

function updatePolice(dt) {
  if (GS.phase !== 'chase') return;

  const sirenFlip = Math.floor(GS.frameCount / 10) % 2 === 0;

  // Backup spawn
  backupTimer++;
  if (backupTimer >= CFG.backupInterval && GS.wantedStars >= 2) {
    backupTimer = 0;
    spawnPolice(1, GS.wantedStars);
    soundManager.play('siren');
  }

  // Roadblock at high wanted
  roadblockTimer++;
  if (roadblockTimer >= 1800 && GS.wantedStars >= 3) {
    roadblockTimer = 0;
    spawnRoadblock();
  }

  // Tunnel: police hesitate
  const tunnelModifier = GS.inTunnel ? 0.0 : 1.0;

  policeCars.forEach((cop, idx) => {
    if (!cop.alive) return;

    const dx = player.pos.x - cop.pos.x;
    const dz = player.pos.z - cop.pos.z;
    const dist = Math.sqrt(dx*dx + dz*dz);

    // Stuck detection: if cop hasn't moved in a while, turn
    if (GS.frameCount % 60 === 0) {
      const moved = cop.pos.distanceTo(cop.lastPos);
      if (moved < 0.5) {
        cop.angle += Math.PI / 2 + (Math.random() - 0.5) * 0.5;
        cop.stuckTimer++;
      }
      cop.lastPos.copy(cop.pos);
    }

    // Behavior selection
    if (cop.behavior === 'flank' && idx % 3 === 0) {
      // Flanking: aim at player position + perpendicular offset
      const perpX = Math.cos(Math.atan2(dx, dz)) * cop.flankOffset;
      const perpZ = -Math.sin(Math.atan2(dx, dz)) * cop.flankOffset;
      const targetX = player.pos.x + perpX;
      const targetZ = player.pos.z + perpZ;
      const fdx = targetX - cop.pos.x;
      const fdz = targetZ - cop.pos.z;
      steerToward(cop, fdx, fdz);
    } else {
      // Direct chase with slight lead prediction
      const leadTime = 12;
      const futureX = player.pos.x + Math.sin(player.angle) * player.speed * leadTime;
      const futureZ = player.pos.z + Math.cos(player.angle) * player.speed * leadTime;
      steerToward(cop, futureX - cop.pos.x, futureZ - cop.pos.z);
    }

    // Building avoidance for police
    const lookAhead = 6;
    const probeX = cop.pos.x + Math.sin(cop.angle) * lookAhead;
    const probeZ = cop.pos.z + Math.cos(cop.angle) * lookAhead;
    for (const b of worldObjects) {
      if (probeX + 2 > b.minX && probeX - 2 < b.maxX &&
          probeZ + 2 > b.minZ && probeZ - 2 < b.maxZ) {
        cop.angle += 0.1 + Math.random() * 0.05;
        break;
      }
    }

    cop.speed = Math.min(cop.maxSpeed * tunnelModifier, cop.speed + 0.010);

    // Reduce speed at high wanted for balance (police still fast)
    const targetSpeed = inTunnel ? 0 : cop.maxSpeed;
    cop.speed += (targetSpeed - cop.speed) * 0.05;

    cop.pos.x += Math.sin(cop.angle) * cop.speed;
    cop.pos.z += Math.cos(cop.angle) * cop.speed;

    // Siren animation
    const flip = (idx % 2 === 0) ? sirenFlip : !sirenFlip;
    if (cop.mesh.userData.siren1) {
      cop.mesh.userData.siren1.intensity = flip ? 3.0 : 0;
      cop.mesh.userData.siren2.intensity = flip ? 0 : 3.0;
      if (cop.mesh.userData.redLight)
        cop.mesh.userData.redLight.material.color.setHex(flip ? 0xff1111 : 0x440000);
      if (cop.mesh.userData.blueLight)
        cop.mesh.userData.blueLight.material.color.setHex(flip ? 0x0000aa : 0x1111ff);
    }

    cop.mesh.position.set(cop.pos.x, 0, cop.pos.z);
    cop.mesh.rotation.y = cop.angle;

    // Catch check — with fairness radius
    if (dist < CFG.catchRadius && !GS.inTunnel) {
      triggerGameOver('Caught by police!');
    }
  });

  // Alternate behavior each second
  if (GS.frameCount % 180 === 0) {
    policeCars.forEach((cop, idx) => {
      if (!cop.alive) return;
      cop.behavior = idx % 3 === 0 ? 'flank' : 'chase';
    });
  }
}

function steerToward(cop, dx, dz) {
  const targetAngle = Math.atan2(dx, dz);
  let diff = targetAngle - cop.angle;
  while (diff >  Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  cop.angle += Math.sign(diff) * Math.min(Math.abs(diff), CFG.policeTurnSpeed);
}

function spawnRoadblock() {
  // Place two police cars perpendicular to player's heading
  const ahead = 60;
  const rx = player.pos.x + Math.sin(player.angle) * ahead;
  const rz = player.pos.z + Math.cos(player.angle) * ahead;

  [-5, 5].forEach(offset => {
    const mesh = buildCar(0xfafafa, 0x111111, 'police');
    const bx = rx + Math.cos(player.angle) * offset;
    const bz = rz - Math.sin(player.angle) * offset;
    mesh.position.set(bx, 0, bz);
    mesh.rotation.y = player.angle + Math.PI / 2;
    scene.add(mesh);

    policeCars.push({
      mesh, type: 'police',
      pos: new THREE.Vector3(bx, 0, bz),
      angle: player.angle + Math.PI / 2,
      speed: 0, maxSpeed: CFG.policeBaseSpeed,
      alive: true, difficulty: GS.wantedStars,
      behavior: 'chase', flankOffset: 0,
      stuckTimer: 0, lastPos: new THREE.Vector3(bx, 0, bz),
    });
  });
}

function escalateWanted() {
  const level = GS.wantedStars;
  soundManager.play('wantedUp');

  if (level === 2) spawnPolice(1, 2);
  if (level === 3) { spawnPolice(2, 3); soundManager.play('siren'); }
  if (level === 4) spawnPolice(2, 4);
  if (level === 5) { spawnPolice(3, 5); soundManager.play('siren'); }
}


/* ══════════════════════════════════════════════════
   9. PARTICLE SYSTEM
══════════════════════════════════════════════════ */
const particles = [];

// Shared geometries for perf
const sparkGeo  = new THREE.SphereGeometry(0.14, 4, 4);
const smokeGeo  = new THREE.SphereGeometry(0.25, 4, 4);

function spawnSparks(x, y, z, count = 10, color = 0xffaa00) {
  if (particles.length >= CFG.maxParticles) return; // cap
  for (let i = 0; i < count; i++) {
    const mat  = new THREE.MeshBasicMaterial({ color });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    mesh.position.set(x, y + 0.5, z);
    scene.add(mesh);
    const vel = new THREE.Vector3(
      (Math.random()-0.5)*0.40,
      Math.random()*0.30 + 0.08,
      (Math.random()-0.5)*0.40
    );
    particles.push({ mesh, vel, life: CFG.sparkLife, maxLife: CFG.sparkLife, type: 'spark' });
  }
}

function spawnExhaust(x, y, z) {
  if (particles.length >= CFG.maxParticles) return;
  if (Math.random() > 0.45) return;
  const mat  = new THREE.MeshBasicMaterial({ color: 0x334466, transparent: true, opacity: 0.45 });
  const mesh = new THREE.Mesh(smokeGeo, mat);
  mesh.position.set(x, y + 0.35, z);
  scene.add(mesh);
  const vel = new THREE.Vector3(
    (Math.random()-0.5)*0.04,
    Math.random()*0.05,
    (Math.random()-0.5)*0.04
  );
  particles.push({ mesh, vel, life: 28, maxLife: 28, type: 'exhaust' });
}

// Skid mark (flat plane on road surface)
const skidPool = [];
const skidMat  = new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.55 });
const skidGeo  = new THREE.PlaneGeometry(0.6, 1.5);

function spawnSkidMark(x, z) {
  if (skidPool.length > 60) {
    const old = skidPool.shift();
    scene.remove(old);
    return;
  }
  const mesh = new THREE.Mesh(skidGeo, skidMat.clone());
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = player.angle;
  mesh.position.set(x, 0.015, z);
  scene.add(mesh);
  skidPool.push(mesh);
  // Fade old skids
  setTimeout(() => {
    if (mesh.material) mesh.material.opacity = 0.15;
  }, 3000);
}

function spawnExplosion(x, z) {
  spawnSparks(x, 0.5, z, 30, 0xff4400);
  spawnSparks(x, 0.5, z, 20, 0xffaa00);
  spawnSparks(x, 0.5, z, 15, 0xffff00);
  screenShake(10);
  soundManager.play('explosion');

  // Fire particles
  for (let i = 0; i < 8; i++) {
    setTimeout(() => spawnSparks(x + (Math.random()-0.5)*3, 0.5, z + (Math.random()-0.5)*3, 6, 0xff3300), i * 80);
  }
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life--;
    p.mesh.position.add(p.vel);

    if (p.type === 'spark') {
      p.vel.y -= 0.016;
      const s = p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.01, s));
    } else {
      if (p.mesh.material) p.mesh.material.opacity = (p.life / p.maxLife) * 0.45;
      const s = 1 + (1 - p.life / p.maxLife) * 1.8;
      p.mesh.scale.setScalar(s);
    }

    if (p.life <= 0) {
      scene.remove(p.mesh);
      if (p.mesh.material) p.mesh.material.dispose();
      particles.splice(i, 1);
    }
  }
}


/* ══════════════════════════════════════════════════
   RAIN SYSTEM
══════════════════════════════════════════════════ */
function buildRain() {
  const count = 600;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i*3]   = (Math.random() - 0.5) * 300;
    positions[i*3+1] = Math.random() * 60;
    positions[i*3+2] = (Math.random() - 0.5) * 300;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0x88aacc, size: 0.25, transparent: true, opacity: 0.45 });
  rainSystem = new THREE.Points(geo, mat);
  scene.add(rainSystem);
}

function updateRain() {
  if (!rainSystem) return;
  const pos = rainSystem.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, pos.getY(i) - 0.8);
    pos.setZ(i, pos.getZ(i) + 0.15);
    if (pos.getY(i) < 0) {
      pos.setY(i, 60);
      pos.setX(i, (Math.random() - 0.5) * 300);
      pos.setZ(i, (Math.random() - 0.5) * 300);
    }
  }
  pos.needsUpdate = true;
  rainSystem.position.set(player.pos.x, 0, player.pos.z);
}


/* ══════════════════════════════════════════════════
   10. HUD UPDATER — minimap, combo, wanted
══════════════════════════════════════════════════ */
let minimapCtx = null;

function initMinimap() {
  const canvas = document.getElementById('minimap-canvas');
  if (!canvas) return;
  minimapCtx = canvas.getContext('2d');
}

function updateMinimap() {
  if (!minimapCtx) return;
  const ctx = minimapCtx;
  const W = 120, H = 120;
  const scale = W / 460; // world -230..230 → 0..120

  ctx.clearRect(0, 0, W, H);

  // Background
  ctx.fillStyle = 'rgba(5,5,20,0.85)';
  ctx.fillRect(0, 0, W, H);

  // Roads (simplified)
  ctx.strokeStyle = 'rgba(26,26,40,0.9)';
  ctx.lineWidth = CFG.roadWidth * scale;
  for (let r = -240; r <= 240; r += CFG.blockSize) {
    const c = (r + 230) * scale;
    ctx.beginPath(); ctx.moveTo(0, c); ctx.lineTo(W, c); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c, 0); ctx.lineTo(c, H); ctx.stroke();
  }

  // Buildings dots
  ctx.fillStyle = 'rgba(30,30,50,0.8)';
  worldObjects.forEach(b => {
    const mx = (b.cx + 230) * scale - 2;
    const mz = (b.cz + 230) * scale - 2;
    ctx.fillRect(mx, mz, 4, 4);
  });

  // Pickups
  pickups.forEach(p => {
    if (!p.active) return;
    ctx.fillStyle = p.type === 'repair' ? '#00ff88' : '#00ffff';
    const mx = (p.pos.x + 230) * scale;
    const mz = (p.pos.z + 230) * scale;
    ctx.fillRect(mx - 2, mz - 2, 4, 4);
  });

  // NPCs
  ctx.fillStyle = '#aaaaaa';
  npcs.forEach(n => {
    if (!n.alive) return;
    const mx = (n.pos.x + 230) * scale;
    const mz = (n.pos.z + 230) * scale;
    ctx.fillRect(mx - 1, mz - 1, 3, 3);
  });

  // Police
  ctx.fillStyle = '#3366ff';
  policeCars.forEach(c => {
    if (!c.alive) return;
    const mx = (c.pos.x + 230) * scale;
    const mz = (c.pos.z + 230) * scale;
    ctx.fillRect(mx - 2, mz - 2, 4, 4);
  });

  // Player — bright pink dot with direction indicator
  const px = (player.pos.x + 230) * scale;
  const pz = (player.pos.z + 230) * scale;
  ctx.fillStyle = '#ff2d78';
  ctx.beginPath();
  ctx.arc(px, pz, 3.5, 0, Math.PI*2);
  ctx.fill();

  // Border
  ctx.strokeStyle = 'rgba(0,255,231,0.4)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0, 0, W, H);
}

function updateHUD() {
  const hp = GS.health / GS.maxHealth;
  document.getElementById('health-bar').style.width = (hp * 100) + '%';
  document.getElementById('health-val').textContent = Math.ceil(GS.health) + '%';

  // Health bar color
  const hb = document.getElementById('health-bar');
  hb.style.background = hp > 0.5 ? '#00ff88' : hp > 0.25 ? '#ffaa00' : '#ff2200';

  document.getElementById('nitro-bar').style.width = (GS.nitro / GS.maxNitro * 100) + '%';
  document.getElementById('nitro-bar').style.background = player.nitroActive ? '#00ffff' : '#0088ff';

  const kmh = Math.round(Math.abs(player.speed) * 350);
  document.getElementById('speed-val').textContent = kmh;
  if (kmh > GS.topSpeed) GS.topSpeed = kmh;

  document.getElementById('score-val').textContent = GS.score;

  // Money
  const moneyEl = document.getElementById('money-val');
  if (moneyEl) moneyEl.textContent = '$' + GS.money;

  // Wanted stars
  document.querySelectorAll('.star').forEach((s, i) => {
    s.classList.toggle('active', i < GS.wantedStars);
  });

  // Survival time
  const timeEl = document.getElementById('time-val');
  if (timeEl && GS.phase === 'chase') {
    const secs = Math.floor(GS.survivalTime / 60);
    timeEl.textContent = secs + 's';
  }

  // Tunnel indicator
  const tunnelEl = document.getElementById('tunnel-indicator');
  if (tunnelEl) {
    tunnelEl.style.display = GS.inTunnel ? 'block' : 'none';
  }

  updateMinimap();
}


/* ══════════════════════════════════════════════════
   11. INPUT HANDLER — keyboard + touch
══════════════════════════════════════════════════ */
function initInput() {
  const map = {
    ArrowUp:'up',    KeyW:'up',
    ArrowDown:'down', KeyS:'down',
    ArrowLeft:'left', KeyA:'left',
    ArrowRight:'right', KeyD:'right',
    Space:'space',   ShiftLeft:'shift', ShiftRight:'shift'
  };
  document.addEventListener('keydown', e => {
    if (map[e.code]) { KEYS[map[e.code]] = true; e.preventDefault(); }
  });
  document.addEventListener('keyup', e => {
    if (map[e.code]) KEYS[map[e.code]] = false;
  });

  // Touch controls
  initTouchControls();
}

function initTouchControls() {
  const btns = {
    'touch-up':    'up',
    'touch-down':  'down',
    'touch-left':  'left',
    'touch-right': 'right',
    'touch-nitro': 'shift',
    'touch-brake': 'space',
  };

  Object.entries(btns).forEach(([id, key]) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('touchstart', e => { KEYS[key] = true; e.preventDefault(); }, { passive: false });
    el.addEventListener('touchend',   e => { KEYS[key] = false; }, { passive: false });
    el.addEventListener('mousedown',  () => KEYS[key] = true);
    el.addEventListener('mouseup',    () => KEYS[key] = false);
  });
}


/* ══════════════════════════════════════════════════
   CAMERA — smooth isometric with shake
══════════════════════════════════════════════════ */
const camOffset = new THREE.Vector3(90, 90, 90);
const camTarget = new THREE.Vector3();
const camBase   = new THREE.Vector3();

function updateCamera() {
  // Smooth follow
  camBase.copy(player.pos).add(camOffset);
  camera.position.lerp(camBase, 0.075);
  camTarget.lerp(player.pos, 0.075);
  camera.lookAt(camTarget);

  // Screen shake
  if (GS.screenShake > 0.05) {
    const s = GS.screenShake * 0.025;
    camera.position.x += (Math.random() - 0.5) * s;
    camera.position.y += (Math.random() - 0.5) * s;
  }
}


/* ══════════════════════════════════════════════════
   SIREN OVERLAY
══════════════════════════════════════════════════ */
const sirenOverlay = document.getElementById('siren-overlay');
let sirenTimer = 0;

function updateSiren() {
  if (GS.phase !== 'chase') {
    sirenOverlay.className = '';
    return;
  }
  sirenTimer++;
  const beat = Math.floor(sirenTimer / 14) % 2;
  sirenOverlay.className = beat === 0 ? 'flash-red' : 'flash-blue';
}


/* ══════════════════════════════════════════════════
   STREET GLOW — follow player
══════════════════════════════════════════════════ */
function updateEnvironment() {
  if (streetGlow) {
    streetGlow.position.x = player.pos.x;
    streetGlow.position.z = player.pos.z;
  }
}


/* ══════════════════════════════════════════════════
   TRIGGER CHASE
══════════════════════════════════════════════════ */
function triggerChase() {
  if (GS.phase === 'chase') return;
  GS.phase = 'chase';
  GS.wantedStars = 1;

  const freeMsg  = document.getElementById('msg-freeroam');
  const instrMsg = document.getElementById('msg-instruction');
  if (freeMsg)  freeMsg.style.display = 'none';
  if (instrMsg) instrMsg.style.display = 'none';

  const chaseMsg = document.getElementById('msg-chase');
  if (chaseMsg) {
    chaseMsg.style.display = 'block';
    setTimeout(() => {
      chaseMsg.style.animation = 'msgFade 0.8s ease forwards';
      setTimeout(() => { chaseMsg.style.display = 'none'; }, 800);
    }, 3500);
  }

  spawnPolice(2, 1);
  policeSpawned = true;
  soundManager.play('siren');
}


/* ══════════════════════════════════════════════════
   14. SOUND SYSTEM — Web Audio API
══════════════════════════════════════════════════ */
const soundManager = (() => {
  let ctx = null;

  function getCtx() {
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e) {}
    }
    return ctx;
  }

  function tone(freq, type, duration, gain = 0.15, detune = 0) {
    const c = getCtx();
    if (!c) return;
    try {
      const osc = c.createOscillator();
      const g   = c.createGain();
      osc.connect(g);
      g.connect(c.destination);
      osc.frequency.value = freq;
      osc.type = type;
      osc.detune.value = detune;
      g.gain.setValueAtTime(gain, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
      osc.start(c.currentTime);
      osc.stop(c.currentTime + duration);
    } catch(e) {}
  }

  function noise(duration, gain = 0.1) {
    const c = getCtx();
    if (!c) return;
    try {
      const buf  = c.createBuffer(1, c.sampleRate * duration, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource();
      src.buffer = buf;
      const g = c.createGain();
      g.gain.setValueAtTime(gain, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
      src.connect(g);
      g.connect(c.destination);
      src.start();
    } catch(e) {}
  }

  let sirenInterval = null;
  let lastSiren = 0;

  return {
    play(id) {
      switch(id) {
        case 'crash':
          noise(0.18, 0.22);
          tone(80, 'sawtooth', 0.2, 0.12);
          break;
        case 'explosion':
          noise(0.5, 0.35);
          tone(55, 'sawtooth', 0.4, 0.18);
          tone(40, 'sine',     0.6, 0.12);
          break;
        case 'pickup':
          tone(880, 'sine', 0.1, 0.12);
          setTimeout(() => tone(1100, 'sine', 0.12, 0.1), 80);
          break;
        case 'siren':
          if (Date.now() - lastSiren < 2000) return;
          lastSiren = Date.now();
          tone(640, 'sawtooth', 0.4, 0.08);
          setTimeout(() => tone(480, 'sawtooth', 0.4, 0.08), 400);
          break;
        case 'wantedUp':
          tone(330, 'square', 0.15, 0.1);
          setTimeout(() => tone(440, 'square', 0.15, 0.1), 120);
          setTimeout(() => tone(550, 'square', 0.2,  0.12), 240);
          break;
      }
    },
    // Engine hum — called each frame while moving
    engineHum(speed) {
      // Too expensive per-frame, do only occasionally
      if (GS.frameCount % 30 !== 0) return;
      if (Math.abs(speed) < 0.02) return;
      const freq = 60 + Math.abs(speed) * 300;
      tone(freq, 'sawtooth', 0.06, 0.02);
    }
  };
})();


/* ══════════════════════════════════════════════════
   15. SAVE SYSTEM
══════════════════════════════════════════════════ */
function saveHighScore() {
  const profile = JSON.parse(localStorage.getItem('pce_profile') || '{}');
  if (GS.score > (profile.highScore || 0)) {
    profile.highScore = GS.score;
    localStorage.setItem('pce_profile', JSON.stringify(profile));
  }
}


/* ══════════════════════════════════════════════════
   TRIGGER GAME OVER
══════════════════════════════════════════════════ */
function triggerGameOver(reason) {
  if (GS.phase === 'over') return;
  GS.phase = 'over';
  saveHighScore();
  spawnExplosion(player.pos.x, player.pos.z);

  const profile = JSON.parse(localStorage.getItem('pce_profile') || '{}');
  document.getElementById('go-reason').textContent = reason;
  document.getElementById('go-name').textContent   = (profile.username || '?').toUpperCase();
  document.getElementById('go-score').textContent  = GS.score;
  document.getElementById('go-speed').textContent  = GS.topSpeed + ' km/h';

  const hiEl = document.getElementById('go-highscore');
  if (hiEl) hiEl.textContent = 'Best: ' + (profile.highScore || GS.score);

  const survEl = document.getElementById('go-time');
  if (survEl) survEl.textContent = Math.floor(GS.survivalTime / 60) + 's survived';

  document.getElementById('game-over-screen').style.display = 'flex';
}

document.getElementById('restart-btn').addEventListener('click', () => {
  location.reload();
});


/* ══════════════════════════════════════════════════
   FREE ROAM MESSAGES
══════════════════════════════════════════════════ */
function setupFreeRoamMessages() {
  const freeMsg  = document.getElementById('msg-freeroam');
  const floatMsg = document.getElementById('msg-instruction');

  setTimeout(() => {
    if (freeMsg) {
      freeMsg.classList.add('msg-fade-out');
      setTimeout(() => { if (freeMsg) freeMsg.style.display = 'none'; }, 800);
    }
  }, 5000);

  setTimeout(() => {
    if (floatMsg) {
      floatMsg.style.transition = 'opacity 1s';
      floatMsg.style.opacity = '0';
      setTimeout(() => { if (floatMsg) floatMsg.style.display = 'none'; }, 1000);
    }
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
  updateRain();
  updateCamera();
  updateEnvironment();
  updateHUD();
  updateSiren();

  soundManager.engineHum(player.speed);

  renderer.render(scene, camera);
}


/* ══════════════════════════════════════════════════
   START GAME
══════════════════════════════════════════════════ */
function startGame() {
  initThree();
  buildWorld();
  initPlayer();
  spawnNPCs();
  initInput();
  initMinimap();
  setupFreeRoamMessages();
  clock.start();
  gameLoop();
}
