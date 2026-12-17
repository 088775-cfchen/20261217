import * as THREE from 'three';

// ==========================================
// 1. 取得畫面上的 HTML 元素
// ==========================================
const promptEl = document.getElementById('prompt');
const bannerEl = document.getElementById('banner');
const fadeEl = document.getElementById('fade');
const gameFrame = document.getElementById('gameFrame');

// ==========================================
// 2. 初始化 Three.js 場景、相機、渲染器
// ==========================================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb); // 天藍色背景
scene.fog = new THREE.Fog(0x87ceeb, 25, 70); // 遠方淡淡的霧氣

const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  150
);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true; // 開啟陰影
document.body.appendChild(renderer.domElement);

// 加入燈光：環境光 + 太陽光（平行光）
const hemiLight = new THREE.HemisphereLight(0xffffff, 0x447744, 0.75);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
dirLight.position.set(18, 28, 16);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(1024, 1024);
dirLight.shadow.camera.near = 2;
dirLight.shadow.camera.far = 80;
const d = 24;
dirLight.shadow.camera.left = -d;
dirLight.shadow.camera.right = d;
dirLight.shadow.camera.top = d;
dirLight.shadow.camera.bottom = -d;
scene.add(dirLight);

// ==========================================
// 3. 建立地面 (40x40 草地) 與十字道路
// ==========================================
const WORLD_HALF = 19.2; // 主角可走動的邊界（留一點邊距避免掉出 40x40）

const groundGeo = new THREE.PlaneGeometry(40, 40);
const groundMat = new THREE.MeshStandardMaterial({ color: 0x56a356 });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
ground.name = 'ground';
scene.add(ground);

// 十字道路
const roadMat = new THREE.MeshStandardMaterial({ color: 0x4a4e54 });
const roadH = new THREE.Mesh(new THREE.PlaneGeometry(40, 5), roadMat);
roadH.rotation.x = -Math.PI / 2;
roadH.position.y = 0.01;
roadH.receiveShadow = true;
scene.add(roadH);

const roadV = new THREE.Mesh(new THREE.PlaneGeometry(5, 40), roadMat);
roadV.rotation.x = -Math.PI / 2;
roadV.position.y = 0.015;
roadV.receiveShadow = true;
scene.add(roadV);

// 道路白色虛線
const stripeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
for (let i = -18; i <= 18; i += 4) {
  if (Math.abs(i) < 3) continue;
  const s1 = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.2), stripeMat);
  s1.rotation.x = -Math.PI / 2;
  s1.position.set(i, 0.02, 0);
  scene.add(s1);

  const s2 = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 1.8), stripeMat);
  s2.rotation.x = -Math.PI / 2;
  s2.position.set(0, 0.02, i);
  scene.add(s2);
}

// 用來存放所有會擋住主角的碰撞方塊 { minX, maxX, minZ, maxZ }
const colliders = [];
// 用來存放可互動的商店門資訊
const shops = [];

// 工具函式：用 CanvasTexture 製作發光招牌
function createSignTexture(text, bgColor, textColor, borderColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  ctx.font = 'bold 58px "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = textColor;
  ctx.shadowBlur = 18;
  ctx.fillStyle = textColor;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  return new THREE.CanvasTexture(canvas);
}

// ==========================================
// 4. 建立房子（一般房屋、電玩店、書店）
// ==========================================

// 一般房子：方塊 + 四角錐屋頂
function createPyramidHouse(x, z, w, h, d, wallColor, roofColor) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color: wallColor })
  );
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.4, 4),
    new THREE.MeshStandardMaterial({ color: roofColor })
  );
  roof.position.y = h + 1.2;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  group.add(roof);

  group.position.set(x, 0, z);
  scene.add(group);

  colliders.push({
    minX: x - w / 2 - 0.5,
    maxX: x + w / 2 + 0.5,
    minZ: z - d / 2 - 0.5,
    maxZ: z + d / 2 + 0.5
  });
}

// 特色房子：多邊形方塊 + 圓形屋頂
function createPolygonHouse(x, z, radius, h, sides, wallColor, roofColor) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, h, sides),
    new THREE.MeshStandardMaterial({ color: wallColor })
  );
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.04, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: roofColor })
  );
  roof.position.y = h;
  roof.castShadow = true;
  group.add(roof);

  group.position.set(x, 0, z);
  scene.add(group);

  colliders.push({
    minX: x - radius - 0.4,
    maxX: x + radius + 0.4,
    minZ: z - radius - 0.4,
    maxZ: z + radius + 0.4
  });
}

// 建立可開門的商店（電玩店與書店共用）
function createShop({ id, name, x, z, w, h, d, wallColor, roofColor, signText, signBg, signTextColor, url }) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  scene.add(group);

  // 房子本體
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color: wallColor })
  );
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 屋頂裝飾
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(w, d) * 0.72, 2.2, 4),
    new THREE.MeshStandardMaterial({ color: roofColor })
  );
  roof.position.y = h + 1.1;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  group.add(roof);

  // 屋頂招牌（CanvasTexture）
  const signTex = createSignTexture(signText, signBg, signTextColor, signTextColor);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.85, 1.5, 0.25),
    new THREE.MeshBasicMaterial({ map: signTex })
  );
  sign.position.set(0, h + 0.8, d / 2 + 0.2);
  group.add(sign);

  // 門框（黑色的門洞背景）
  const doorW = 1.6;
  const doorH = 2.4;
  const darkInside = new THREE.Mesh(
    new THREE.PlaneGeometry(doorW, doorH),
    new THREE.MeshBasicMaterial({ color: 0x05050a })
  );
  darkInside.position.set(0, doorH / 2, d / 2 + 0.02);
  group.add(darkInside);

  // 門的旋轉軸心（放在門的左邊）
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-doorW / 2, 0, d / 2 + 0.05);
  group.add(doorPivot);

  const doorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(doorW, doorH, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x3b2416 })
  );
  doorMesh.position.set(doorW / 2, doorH / 2, 0);
  doorPivot.add(doorMesh);

  // 門把
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xffd700 })
  );
  knob.position.set(doorW - 0.25, doorH / 2 - 0.1, 0.12);
  doorPivot.add(knob);

  // 加入碰撞框
  colliders.push({
    minX: x - w / 2 - 0.5,
    maxX: x + w / 2 + 0.5,
    minZ: z - d / 2 - 0.5,
    maxZ: z + d / 2 + 0.5
  });

  // 記錄商店資料供互動判斷使用
  shops.push({
    id,
    name,
    url,
    doorPivot,
    doorAngle: 0,
    targetAngle: 0,
    doorWorldPos: new THREE.Vector3(x, 0, z + d / 2 + 0.8),
    insidePos: new THREE.Vector3(x, 0, z + d / 2 - 0.4),
    outsidePos: new THREE.Vector3(x, 0, z + d / 2 + 2.5)
  });
}

// 擺放主要建築：電玩店（深紫色大房子 + 霓虹粉紅字招牌）
createShop({
  id: 'game',
  name: '電玩店',
  x: -8.5,
  z: -8.5,
  w: 6.5,
  h: 4.8,
  d: 5.5,
  wallColor: 0x4b0082,
  roofColor: 0x2e0854,
  signText: 'GAME 電玩店',
  signBg: '#1c052b',
  signTextColor: '#ff44cc',
  url: './game/index.html'
});

// 擺放新增建築：書店（溫暖橘棕色 + 數學問答入口）
createShop({
  id: 'math',
  name: '書店',
  x: 8.5,
  z: -8.5,
  w: 6.0,
  h: 4.4,
  d: 5.2,
  wallColor: 0xd9822b,
  roofColor: 0x7c3f00,
  signText: 'MATH 書店',
  signBg: '#2b1b0e',
  signTextColor: '#ffe066',
  url: './math/index.html'
});

// 其他不同顏色與形狀的房子
createPyramidHouse(-9.5, 9.5, 4.5, 3.2, 4.5, 0xf2c94c, 0xc0392b);
createPolygonHouse(9.5, 9.5, 2.8, 3.6, 6, 0x56ccf2, 0x2f80ed);

// ==========================================
// 5. 種植多棵不同顏色的樹
// ==========================================
function createTree(x, z, leafColor) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.3, 1.4, 8),
    new THREE.MeshStandardMaterial({ color: 0x6b4226 })
  );
  trunk.position.y = 0.7;
  trunk.castShadow = true;
  tree.add(trunk);

  const leaves = new THREE.Mesh(
    new THREE.ConeGeometry(1.2, 2.8, 8),
    new THREE.MeshStandardMaterial({ color: leafColor })
  );
  leaves.position.y = 2.6;
  leaves.castShadow = true;
  tree.add(leaves);

  tree.position.set(x, 0, z);
  scene.add(tree);
}

const treeSpots = [
  [-15, -14, 0x2e8b57], [-16, -6, 0x3cb371], [-14, 15, 0x228b22],
  [15, -14, 0x8fbc8f], [16, -5, 0x2e8b57], [15, 14, 0x3cb371],
  [-4, 14, 0x9acd32], [4, 14, 0x228b22], [15, 5, 0xe67e22],
  [-15, 5, 0xf39c12]
];
treeSpots.forEach(([x, z, c]) => createTree(x, z, c));

// ==========================================
// 6. 建立主角（方塊身體、球形頭、圓柱手腳、紅帽子）與隨行小狗
// ==========================================
const player = new THREE.Group();
player.position.set(0, 0, 6);
scene.add(player);

const bodyMesh = new THREE.Mesh(
  new THREE.BoxGeometry(0.7, 0.85, 0.45),
  new THREE.MeshStandardMaterial({ color: 0x2980b9 })
);
bodyMesh.position.y = 1.05;
bodyMesh.castShadow = true;
player.add(bodyMesh);

const headMesh = new THREE.Mesh(
  new THREE.SphereGeometry(0.32, 16, 16),
  new THREE.MeshStandardMaterial({ color: 0xffd1b3 })
);
headMesh.position.y = 1.8;
headMesh.castShadow = true;
player.add(headMesh);

const hatBase = new THREE.Mesh(
  new THREE.CylinderGeometry(0.34, 0.34, 0.22, 16),
  new THREE.MeshStandardMaterial({ color: 0xe74c3c })
);
hatBase.position.y = 2.05;
player.add(hatBase);
const hatBrim = new THREE.Mesh(
  new THREE.BoxGeometry(0.55, 0.06, 0.4),
  new THREE.MeshStandardMaterial({ color: 0xc0392b })
);
hatBrim.position.set(0, 1.97, 0.22);
player.add(hatBrim);

// 建立手腳的通用函式（用 Group 當關節軸心）
function makeLimb(x, y, r, len, color) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, 0);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, len, 10),
    new THREE.MeshStandardMaterial({ color })
  );
  mesh.position.y = -len / 2;
  mesh.castShadow = true;
  pivot.add(mesh);
  return pivot;
}

const leftArm = makeLimb(-0.48, 1.4, 0.1, 0.65, 0x2980b9);
const rightArm = makeLimb(0.48, 1.4, 0.1, 0.65, 0x2980b9);
const leftLeg = makeLimb(-0.2, 0.65, 0.12, 0.65, 0x34495e);
const rightLeg = makeLimb(0.2, 0.65, 0.12, 0.65, 0x34495e);
player.add(leftArm, rightArm, leftLeg, rightLeg);

// 跟隨在主角旁邊的小狗
const dog = new THREE.Group();
const dogBody = new THREE.Mesh(
  new THREE.BoxGeometry(0.35, 0.3, 0.6),
  new THREE.MeshStandardMaterial({ color: 0xd2a679 })
);
dogBody.position.y = 0.35;
dogBody.castShadow = true;
dog.add(dogBody);
const dogHead = new THREE.Mesh(
  new THREE.SphereGeometry(0.2, 12, 12),
  new THREE.MeshStandardMaterial({ color: 0xc68642 })
);
dogHead.position.set(0, 0.55, 0.3);
dog.add(dogHead);
dog.position.set(1.2, 0, 6.2);
scene.add(dog);

// ==========================================
// 7. 新增：場景上的動物（貓、狗、兔子）與來回走動的多位 NPC 行人
// ==========================================

// 存放所有會自己巡邏走動的動物與 NPC
const walkers = [];

// 建立小貓的 3D 模型
function createCat(color = 0xf5a623) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.55), mat);
  body.position.y = 0.28;
  body.castShadow = true;
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), mat);
  head.position.set(0, 0.48, 0.28);
  g.add(head);

  // 兩隻尖尖的貓耳朵
  const earGeo = new THREE.ConeGeometry(0.06, 0.14, 4);
  const earL = new THREE.Mesh(earGeo, mat);
  earL.position.set(-0.09, 0.65, 0.28);
  const earR = earL.clone();
  earR.position.x = 0.09;
  g.add(earL, earR);

  // 翹起來的尾巴
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.38, 6), mat);
  tail.position.set(0, 0.45, -0.32);
  tail.rotation.x = -0.5;
  g.add(tail);
  return g;
}

// 建立小狗的 3D 模型（路上的小狗）
function createDogModel(color = 0x8b5a2b) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, 0.65), mat);
  body.position.y = 0.34;
  body.castShadow = true;
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), mat);
  head.position.set(0, 0.56, 0.32);
  g.add(head);

  // 垂下來的狗耳朵
  const earGeo = new THREE.BoxGeometry(0.08, 0.18, 0.12);
  const earL = new THREE.Mesh(earGeo, mat);
  earL.position.set(-0.18, 0.5, 0.32);
  const earR = earL.clone();
  earR.position.x = 0.18;
  g.add(earL, earR);
  return g;
}

// 建立兔子的 3D 模型
function createRabbit(color = 0xffffff) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), mat);
  body.scale.set(0.9, 0.85, 1.1);
  body.position.y = 0.24;
  body.castShadow = true;
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), mat);
  head.position.set(0, 0.44, 0.18);
  g.add(head);

  // 兩隻長耳朵
  const earGeo = new THREE.CylinderGeometry(0.035, 0.045, 0.32, 6);
  const earL = new THREE.Mesh(earGeo, mat);
  earL.position.set(-0.07, 0.68, 0.14);
  const earR = earL.clone();
  earR.position.x = 0.07;
  g.add(earL, earR);
  return g;
}

// 建立來回走動的小鎮居民（NPC）
function createNPC(shirtColor, pantsColor, hatColor) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.78, 0.4),
    new THREE.MeshStandardMaterial({ color: shirtColor })
  );
  body.position.y = 0.98;
  body.castShadow = true;
  g.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xffd1b3 })
  );
  head.position.y = 1.65;
  g.add(head);

  if (hatColor) {
    const hat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.29, 0.31, 0.18, 12),
      new THREE.MeshStandardMaterial({ color: hatColor })
    );
    hat.position.y = 1.88;
    g.add(hat);
  }

  const lArm = makeLimb(-0.42, 1.32, 0.085, 0.58, shirtColor);
  const rArm = makeLimb(0.42, 1.32, 0.085, 0.58, shirtColor);
  const lLeg = makeLimb(-0.18, 0.6, 0.1, 0.6, pantsColor);
  const rLeg = makeLimb(0.18, 0.6, 0.1, 0.6, pantsColor);
  g.add(lArm, rArm, lLeg, rLeg);

  return { group: g, lArm, rArm, lLeg, rLeg };
}

// 加入巡邏角色：給定起點 pointA、終點 pointB、速度、是否用跳躍動畫
function addWalker(obj, pointA, pointB, speed, { isHop = false, limbs = null } = {}) {
  obj.position.set(pointA[0], 0, pointA[1]);
  scene.add(obj);
  walkers.push({
    obj,
    a: new THREE.Vector3(pointA[0], 0, pointA[1]),
    b: new THREE.Vector3(pointB[0], 0, pointB[1]),
    toB: true,
    speed,
    isHop,
    limbs,
    phase: Math.random() * Math.PI * 2
  });
}

// 在場景中加入貓、狗、兔子（會從 A 點走到 B 點再折返）
addWalker(createCat(0xf5a623), [-5, -3.5], [5, -3.5], 2.0);        // 橘貓在商店前逛街
addWalker(createCat(0x333333), [4.5, 4.5], [13.5, 4.5], 1.7);       // 黑貓在東側散步
addWalker(createDogModel(0x8b5a2b), [-12, 3.5], [-4, 3.5], 2.6);    // 棕狗在西側小跑
addWalker(createRabbit(0xffffff), [-13, -1.5], [-6, -1.5], 2.2, { isHop: true }); // 白兔跳來跳去
addWalker(createRabbit(0xffc0cb), [6, 13.5], [13, 13.5], 2.0, { isHop: true });   // 粉紅兔在草地跳

// 在場景中加入多位 NPC 行人，沿著十字道路走動
const npcConfigs = [
  { shirt: 0x2ecc71, pants: 0x2c3e50, hat: 0x27ae60, a: [-16, 1.2], b: [16, 1.2], speed: 2.3 },
  { shirt: 0xe67e22, pants: 0x34495e, hat: null,     a: [16, -1.2], b: [-16, -1.2], speed: 2.8 },
  { shirt: 0x9b59b6, pants: 0x2c3e50, hat: 0x8e44ad, a: [1.2, -16], b: [1.2, 16], speed: 2.1 },
  { shirt: 0x1abc9c, pants: 0x222222, hat: 0xf1c40f, a: [-1.2, 16], b: [-1.2, -16], speed: 2.5 }
];
npcConfigs.forEach((cfg) => {
  const npc = createNPC(cfg.shirt, cfg.pants, cfg.hat);
  addWalker(npc.group, cfg.a, cfg.b, cfg.speed, {
    limbs: { lArm: npc.lArm, rArm: npc.rArm, lLeg: npc.lLeg, rLeg: npc.rLeg }
  });
});

// ==========================================
// 8. 控制系統（鍵盤、滑鼠點擊、手機虛擬按鈕）
// ==========================================
const keys = {};
let clickTarget = null;
let mode = 'roam'; // 'roam' | 'entering' | 'inGame' | 'exiting'
let activeShop = null;
let nearbyShop = null;
let walkTime = 0;
let exitTimer = 0;

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyE' && mode === 'roam' && nearbyShop) {
    startEnteringShop(nearbyShop);
  }
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

// 滑鼠點擊地面移動
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (mode !== 'roam' || e.target !== renderer.domElement) return;
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);
  const hits = raycaster.intersectObject(ground);
  if (hits.length > 0) {
    clickTarget = hits[0].point.clone();
  }
});

// 手機觸控按鈕綁定
function bindHold(id, code) {
  const el = document.getElementById(id);
  const start = (e) => { e.preventDefault(); keys[code] = true; clickTarget = null; };
  const end = (e) => { e.preventDefault(); keys[code] = false; };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointerleave', end);
  el.addEventListener('pointercancel', end);
}
bindHold('btnUp', 'ArrowUp');
bindHold('btnDown', 'ArrowDown');
bindHold('btnLeft', 'ArrowLeft');
bindHold('btnRight', 'ArrowRight');

document.getElementById('btnE').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (mode === 'roam' && nearbyShop) {
    startEnteringShop(nearbyShop);
  }
});

// 碰撞檢查函式
function isBlocked(x, z) {
  if (Math.abs(x) > WORLD_HALF || Math.abs(z) > WORLD_HALF) return true;
  for (const c of colliders) {
    if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true;
  }
  return false;
}

// ==========================================
// 9. 進出商店與 postMessage 訊息處理
// ==========================================
function startEnteringShop(shop) {
  mode = 'entering';
  activeShop = shop;
  clickTarget = null;
  promptEl.style.display = 'none';
  shop.targetAngle = -Math.PI * 0.65; // 把門轉開

  setTimeout(() => {
    fadeEl.classList.add('active');
    setTimeout(() => {
      mode = 'inGame';
      gameFrame.src = shop.url;
      gameFrame.style.display = 'block';
      gameFrame.onload = () => {
        gameFrame.focus();
        try { gameFrame.contentWindow.focus(); } catch {}
      };
    }, 600);
  }, 550);
}

window.addEventListener('message', (e) => {
  const data = e.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'game-cleared' || data.type === 'math-cleared') {
    const score = data.score ?? 0;
    const total = data.total ?? 3;
    const title = data.type === 'math-cleared' ? '書店問答完成！' : '闖關完成！';

    gameFrame.style.display = 'none';
    gameFrame.src = 'about:blank';
    fadeEl.classList.remove('active');

    bannerEl.textContent = `${title} 得分 ${score} / ${total}`;
    bannerEl.style.display = 'block';
    setTimeout(() => { bannerEl.style.display = 'none'; }, 4500);

    if (activeShop) {
      player.position.copy(activeShop.insidePos);
      player.rotation.y = 0;
    }
    mode = 'exiting';
    exitTimer = 0;
  }
});

// ==========================================
// 10. 主動畫迴圈
// ==========================================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  // 更新所有商店的門旋轉角度
  for (const s of shops) {
    s.doorAngle = THREE.MathUtils.lerp(s.doorAngle, s.targetAngle, dt * 6);
    s.doorPivot.rotation.y = s.doorAngle;
  }

  // 更新所有動物與 NPC 從 A 點走到 B 點再折返
  for (const w of walkers) {
    const target = w.toB ? w.b : w.a;
    const dir = new THREE.Vector3().subVectors(target, w.obj.position);
    dir.y = 0;
    const dist = dir.length();

    if (dist < 0.25) {
      w.toB = !w.toB; // 到達終點就掉頭走回去
    } else {
      dir.normalize();
      w.obj.position.addScaledVector(dir, w.speed * dt);
      w.obj.rotation.y = Math.atan2(dir.x, dir.z);
    }

    w.phase += dt * (w.isHop ? 9 : 8);
    if (w.isHop) {
      // 兔子用跳躍前進
      w.obj.position.y = Math.abs(Math.sin(w.phase)) * 0.35;
    } else if (w.limbs) {
      // NPC 手腳擺動動畫
      const swing = Math.sin(w.phase) * 0.6;
      w.limbs.lArm.rotation.x = swing;
      w.limbs.rArm.rotation.x = -swing;
      w.limbs.lLeg.rotation.x = -swing;
      w.limbs.rLeg.rotation.x = swing;
    }
  }

  let isMoving = false;

  if (mode === 'roam') {
    const speed = 6.0;
    let dx = 0;
    let dz = 0;

    if (keys['ArrowUp'] || keys['KeyW']) dz -= 1;
    if (keys['ArrowDown'] || keys['KeyS']) dz += 1;
    if (keys['ArrowLeft'] || keys['KeyA']) dx -= 1;
    if (keys['ArrowRight'] || keys['KeyD']) dx += 1;

    if (dx !== 0 || dz !== 0) {
      clickTarget = null;
      const len = Math.hypot(dx, dz);
      dx /= len; dz /= len;
      isMoving = true;
    } else if (clickTarget) {
      const toX = clickTarget.x - player.position.x;
      const toZ = clickTarget.z - player.position.z;
      const dist = Math.hypot(toX, toZ);
      if (dist > 0.25) {
        dx = toX / dist;
        dz = toZ / dist;
        isMoving = true;
      } else {
        clickTarget = null;
      }
    }

    if (isMoving) {
      const nextX = player.position.x + dx * speed * dt;
      const nextZ = player.position.z + dz * speed * dt;
      if (!isBlocked(nextX, player.position.z)) player.position.x = nextX;
      if (!isBlocked(player.position.x, nextZ)) player.position.z = nextZ;
      player.rotation.y = Math.atan2(dx, dz);
    }

    nearbyShop = null;
    for (const s of shops) {
      const dist = player.position.distanceTo(s.doorWorldPos);
      if (dist < 2.2) {
        nearbyShop = s;
        break;
      }
    }
    if (nearbyShop) {
      promptEl.textContent = `按 E 開門（進入${nearbyShop.name}）`;
      promptEl.style.display = 'block';
    } else {
      promptEl.style.display = 'none';
    }
  } else if (mode === 'entering' && activeShop) {
    player.position.lerp(activeShop.insidePos, dt * 3);
    isMoving = true;
  } else if (mode === 'exiting' && activeShop) {
    exitTimer += dt;
    if (exitTimer < 0.7) {
      player.position.lerp(activeShop.outsidePos, dt * 4);
      isMoving = true;
    } else if (exitTimer < 1.5) {
      const t = (exitTimer - 0.7) / 0.8;
      player.position.y = Math.sin(t * Math.PI) * 1.2;
      leftArm.rotation.x = -Math.PI * 0.9;
      rightArm.rotation.x = -Math.PI * 0.9;
    } else {
      player.position.y = 0;
      activeShop.targetAngle = 0;
      mode = 'roam';
      activeShop = null;
    }
  }

  // 主角走路手腳擺動動畫
  if (isMoving) {
    walkTime += dt * 10;
    const swing = Math.sin(walkTime) * 0.65;
    leftArm.rotation.x = swing;
    rightArm.rotation.x = -swing;
    leftLeg.rotation.x = -swing;
    rightLeg.rotation.x = swing;
  } else if (mode !== 'exiting') {
    leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, 0, dt * 10);
    rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, 0, dt * 10);
    leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, 0, dt * 10);
    rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0, dt * 10);
  }

  // 小狗跟隨主角
  const dogTarget = new THREE.Vector3(
    player.position.x + 1.1,
    0,
    player.position.z + 0.8
  );
  dog.position.lerp(dogTarget, dt * 3);
  dog.lookAt(player.position.x, 0.35, player.position.z);

  // 相機跟隨在主角後上方
  const camOffset = new THREE.Vector3(0, 6.2, 8.8);
  const desiredCam = player.position.clone().add(camOffset);
  camera.position.lerp(desiredCam, dt * 5);
  camera.lookAt(player.position.x, player.position.y + 1.2, player.position.z);

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();