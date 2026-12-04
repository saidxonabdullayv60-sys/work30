import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

// --- SAHNA VA KAMERA ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111318);
scene.fog = new THREE.Fog(0x111318, 15, 65);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 1000);
camera.position.set(0, 1.7, 5);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

// --- YORUG'LIK ---
const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.8);
dirLight.position.set(5, 12, 8);
dirLight.castShadow = true;
scene.add(dirLight);

// --- TIR POLIGONI MUHITI ---
const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 60),
    new THREE.MeshStandardMaterial({ color: 0x1e2026, roughness: 0.8 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(40, 40, 0xe63946, 0x2a2d35);
scene.add(grid);

// Orqa devor
const backWall = new THREE.Mesh(
    new THREE.BoxGeometry(24, 8, 1),
    new THREE.MeshStandardMaterial({ color: 0x181a20 })
);
backWall.position.set(0, 4, -20);
scene.add(backWall);

// Stol (oldinda)
const table = new THREE.Mesh(
    new THREE.BoxGeometry(4, 0.9, 1.2),
    new THREE.MeshStandardMaterial({ color: 0x2b2d36 })
);
table.position.set(0, 0.45, 3.8);
scene.add(table);

// --- 2 TA NISHON (TARGETS) ---
const targets = [];
function createTarget(x, z) {
    const group = new THREE.Group();
    
    // Ustun
    const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.12, 1.2),
        new THREE.MeshStandardMaterial({ color: 0x444444 })
    );
    stand.position.y = 0.6;
    group.add(stand);

    // Nishon doirasi
    const board = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 0.65, 0.1, 32),
        new THREE.MeshStandardMaterial({ color: 0xe63946 })
    );
    board.rotation.x = Math.PI / 2;
    board.position.y = 1.6;
    board.userData.isTarget = true;
    board.userData.parentGroup = group;
    group.add(board);

    // O'rtadagi oq halqa
    const inner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.3, 0.12, 32),
        new THREE.MeshStandardMaterial({ color: 0xffffff })
    );
    inner.rotation.x = Math.PI / 2;
    inner.position.y = 1.6;
    inner.userData.isTarget = true;
    inner.userData.parentGroup = group;
    group.add(inner);

    group.position.set(x, 0, z);
    group.userData = { isDown: false, downTimer: 0 };
    scene.add(group);
    targets.push(group);
}

createTarget(-2.5, -10);
createTarget(2.5, -14);

// --- QUROLLAR VA ANIMATSIYA HOLATLARI ---
const weaponHolder = new THREE.Group();
camera.add(weaponHolder);
scene.add(camera);

const loader = new GLTFLoader();
let weapons = { svd: null, pistol: null };
let activeWeaponKey = 'svd';

// Qurol pozitsiyalari (Hipfire vs ADS Pritsel)
const weaponConfigs = {
    svd: {
        name: 'DRAGUNOV SVD',
        path: './3d/dragunov_svd.glb',
        scale: 0.45,
        hipPos: new THREE.Vector3(0.28, -0.24, -0.55),
        adsPos: new THREE.Vector3(0.0, -0.16, -0.35),
        rotY: Math.PI, // Model teskari tursa 0 yoki Math.PI qilib to'g'rilanadi
        maxAmmo: 10,
        ammo: 10,
        zoomFov: 32,
        isSniper: true
    },
    pistol: {
        name: 'SCI-FI PISTOL',
        path: './3d/sci-fi_pistol.glb',
        scale: 0.35,
        hipPos: new THREE.Vector3(0.25, -0.22, -0.45),
        adsPos: new THREE.Vector3(0.0, -0.15, -0.38),
        rotY: Math.PI,
        maxAmmo: 15,
        ammo: 15,
        zoomFov: 55,
        isSniper: false
    }
};

function loadWeapon(key) {
    const cfg = weaponConfigs[key];
    loader.load(cfg.path, (gltf) => {
        const model = gltf.scene;
        model.scale.set(cfg.scale, cfg.scale, cfg.scale);
        model.rotation.y = cfg.rotY;
        model.position.copy(cfg.hipPos);
        model.visible = (key === activeWeaponKey);
        weaponHolder.add(model);
        weapons[key] = model;
    }, undefined, (err) => {
        console.error('Model yuklashda xato:', cfg.path, err);
    });
}

loadWeapon('svd');
loadWeapon('pistol');

// --- BOSHQARUV (CONTROLS) ---
const controls = new PointerLockControls(camera, document.body);
const blocker = document.getElementById('blocker');

blocker.addEventListener('click', () => {
    if (!is2DMode) controls.lock();
});

controls.addEventListener('lock', () => blocker.style.display = 'none');
controls.addEventListener('unlock', () => {
    if (!is2DMode) blocker.style.display = 'flex';
});

// O'yin o'zgaruvchilari
let isADS = false;
let isReloading = false;
let isInspecting = false;
let inspectTime = 0;
let recoilOffset = 0;
let score = 0;
let is2DMode = false;

const sniperScopeEl = document.getElementById('sniper-scope');
const crosshairEl = document.getElementById('crosshair');
const reloadMsgEl = document.getElementById('reload-msg');

// Ovoz effekti (Web Audio API - tashqi fayl shart emas)
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playShootSound() {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = activeWeaponKey === 'svd' ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(activeWeaponKey === 'svd' ? 140 : 280, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(30, audioCtx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.4, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.18);
}

// Sichqoncha tugmalari (Otish va Pritsel)
window.addEventListener('mousedown', (e) => {
    if (!controls.isLocked && !is2DMode) return;

    if (e.button === 0) shoot(); // Left click
    if (e.button === 2) {        // Right click (Pritsel)
        isADS = true;
        isInspecting = false;
    }
});

window.addEventListener('mouseup', (e) => {
    if (e.button === 2) isADS = false;
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

// Klaviatura (R - Reload, F - Inspect, V - 2D/3D, 1/2 - Qurol)
window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (key === 'r') reload();
    if (key === 'f' && !isReloading && !isADS) {
        isInspecting = !isInspecting;
        inspectTime = 0;
    }
    if (key === 'v') toggle2D3D();
    if (key === '1') switchWeapon('svd');
    if (key === '2') switchWeapon('pistol');
});

document.getElementById('toggle-view-btn').addEventListener('click', toggle2D3D);

function switchWeapon(key) {
    if (isReloading || activeWeaponKey === key) return;
    if (weapons[activeWeaponKey]) weapons[activeWeaponKey].visible = false;
    activeWeaponKey = key;
    if (weapons[activeWeaponKey]) weapons[activeWeaponKey].visible = true;
    isADS = false;
    isInspecting = false;
    updateHUD();
}

function updateHUD() {
    const cfg = weaponConfigs[activeWeaponKey];
    document.getElementById('weapon-name').textContent = cfg.name;
    document.getElementById('current-ammo').textContent = cfg.ammo;
    document.getElementById('max-ammo').textContent = cfg.maxAmmo;
}

// Otish mexanikasi (Raycast)
const raycaster = new THREE.Raycaster();
function shoot() {
    const cfg = weaponConfigs[activeWeaponKey];
    if (isReloading || cfg.ammo <= 0) {
        if (cfg.ammo <= 0) reload();
        return;
    }

    cfg.ammo--;
    isInspecting = false;
    recoilOffset = activeWeaponKey === 'svd' ? 0.14 : 0.07;
    playShootSound();
    updateHUD();

    // Nishonni tekshirish
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    const intersects = raycaster.intersectObjects(scene.children, true);

    for (let hit of intersects) {
        if (hit.object.userData.isTarget) {
            const targetGroup = hit.object.userData.parentGroup;
            if (!targetGroup.userData.isDown) {
                targetGroup.userData.isDown = true;
                targetGroup.userData.downTimer = 2.0; // 2 soniyada qayta turadi
                score += 100;
                document.getElementById('score').textContent = score;
            }
            break;
        }
    }
}

function reload() {
    const cfg = weaponConfigs[activeWeaponKey];
    if (isReloading || cfg.ammo === cfg.maxAmmo) return;
    isReloading = true;
    isADS = false;
    isInspecting = false;
    reloadMsgEl.style.display = 'block';

    setTimeout(() => {
        cfg.ammo = cfg.maxAmmo;
        isReloading = false;
        reloadMsgEl.style.display = 'none';
        updateHUD();
    }, 1500);
}

// 2D (Tepadan) va 3D (FPS) Rejimni almashtirish
function toggle2D3D() {
    is2DMode = !is2DMode;
    const modeLabel = document.getElementById('view-mode');
    if (is2DMode) {
        controls.unlock();
        blocker.style.display = 'none';
        camera.position.set(0, 22, -4);
        camera.lookAt(0, 0, -6);
        modeLabel.textContent = '2D TOP-DOWN';
        isADS = false;
    } else {
        camera.position.set(0, 1.7, 5);
        camera.rotation.set(0, 0, 0);
        modeLabel.textContent = '3D FPS';
        controls.lock();
    }
}

// --- ASOSIY ANIMATSIYA SIKLI (LOOP) ---
const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);
    const delta = clock.getDelta();
    const cfg = weaponConfigs[activeWeaponKey];
    const activeModel = weapons[activeWeaponKey];

    // 1. Pritsel (Zoom) va Scope effekti
    const targetFov = (isADS && !is2DMode) ? cfg.zoomFov : 75;
    camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, delta * 12);
    camera.updateProjectionMatrix();

    if (isADS && cfg.isSniper && camera.fov < 42 && !is2DMode) {
        sniperScopeEl.style.display = 'flex';
        crosshairEl.style.opacity = '0';
        if (activeModel) activeModel.visible = false;
    } else {
        sniperScopeEl.style.display = 'none';
        crosshairEl.style.opacity = is2DMode ? '0' : '1';
        if (activeModel) activeModel.visible = true;
    }

    // 2. Qurol animatsiyalari (ADS, Recoil, Reload, F-Inspect)
    if (activeModel) {
        const targetPos = isADS ? cfg.adsPos.clone() : cfg.hipPos.clone();
        targetPos.z += recoilOffset;
        if (isReloading) targetPos.y -= 0.25;

        activeModel.position.lerp(targetPos, delta * 14);
        recoilOffset = THREE.MathUtils.lerp(recoilOffset, 0, delta * 15);

        if (isInspecting) {
            inspectTime += delta * 2.5;
            activeModel.rotation.y = cfg.rotY + Math.sin(inspectTime) * 0.8;
            activeModel.rotation.z = Math.sin(inspectTime) * 0.3;
            if (inspectTime > Math.PI * 2) isInspecting = false;
        } else if (isReloading) {
            activeModel.rotation.x = THREE.MathUtils.lerp(activeModel.rotation.x, 0.6, delta * 10);
        } else {
            activeModel.rotation.x = THREE.MathUtils.lerp(activeModel.rotation.x, recoilOffset * 1.5, delta * 12);
            activeModel.rotation.y = THREE.MathUtils.lerp(activeModel.rotation.y, cfg.rotY, delta * 12);
            activeModel.rotation.z = THREE.MathUtils.lerp(activeModel.rotation.z, 0, delta * 12);
        }
    }

    // 3. Nishonlarning yiqilishi va qayta turishi
    targets.forEach((t) => {
        if (t.userData.isDown) {
            t.rotation.x = THREE.MathUtils.lerp(t.rotation.x, -Math.PI / 2, delta * 10);
            t.userData.downTimer -= delta;
            if (t.userData.downTimer <= 0) t.userData.isDown = false;
        } else {
            t.rotation.x = THREE.MathUtils.lerp(t.rotation.x, 0, delta * 8);
        }
    });

    renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

updateHUD();
animate();