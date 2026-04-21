import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const TARGET_ASPECT = 3840 / 2160;
const TANK = { w: 12, h: 4.6, d: 7 };
const FRAME_T = 0.44;
const GLASS_T = 0.07; // glass panel thickness

const canvas = document.getElementById("c");
const hint = document.getElementById("hint");

// --- Renderer ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: "high-performance",
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xededeb);

const camera = new THREE.PerspectiveCamera(46, TARGET_ASPECT, 0.1, 200);
function resetCamera() {
  camera.position.set(0, 0.15, 11.8);
  camera.lookAt(0, 0, 0);
}
resetCamera();

// --- Lighting ---
const ambient = new THREE.AmbientLight(0xffffff, 0.25);
scene.add(ambient);

const spot = new THREE.SpotLight(0xffffff, 5.5, 60, Math.PI / 4.2, 0.36, 1.3);
spot.position.set(0, 7, 1.5);
spot.target.position.set(0, -1.5, 0);
spot.castShadow = true;
spot.shadow.mapSize.set(2048, 2048);
spot.shadow.bias = -0.0002;
spot.shadow.camera.near = 1;
spot.shadow.camera.far = 30;
scene.add(spot);
scene.add(spot.target);

const waterFill = new THREE.PointLight(0x44ccbb, 3.5, 16, 1.8);
waterFill.position.set(0, 1.5, 0);
scene.add(waterFill);

const fill = new THREE.DirectionalLight(0xc8eeea, 0.3);
fill.position.set(0, 2, 9);
scene.add(fill);

// --- Caustics ---
const pointerNdc = new THREE.Vector2(0, 0);
const pointerDir = new THREE.Vector3(0, 0, -1);
const raycaster = new THREE.Raycaster();
const lightDir = new THREE.Vector3();
const causticShaders = new Set();

function applyCausticsOverlay(material) {
  if (!material) return material;
  if (Array.isArray(material)) return material.map(applyCausticsOverlay);
  if (!(material.isMeshStandardMaterial || material.isMeshPhysicalMaterial)) return material;

  const m = material.clone();
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uPointerDir = { value: pointerDir };
    shader.uniforms.uLightDir = { value: lightDir };
    shader.uniforms.uCausticsStrength = { value: 0.7 };

    shader.vertexShader = shader.vertexShader.replace(
      "void main() {",
      `varying vec3 vWP;\nvoid main() {`,
    );
    shader.vertexShader = shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>\n  vWP = (modelMatrix * vec4(position, 1.0)).xyz;`,
    );

    const glslInject = /* glsl */ `
varying vec3 vWP;
uniform float uTime; uniform vec3 uPointerDir, uLightDir; uniform float uCausticsStrength;
float ch(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float cn(vec2 p){vec2 i=floor(p),f=fract(p);float a=ch(i),b=ch(i+vec2(1,0)),c=ch(i+vec2(0,1)),d=ch(i+vec2(1,1));vec2 u=f*f*(3.0-2.0*f);return mix(a,b,u.x)+(c-a)*u.y*(1.0-u.x)+(d-b)*u.x*u.y;}
`;
    shader.fragmentShader = shader.fragmentShader.replace("void main() {", `${glslInject}\nvoid main() {`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <output_fragment>", /* glsl */ `
  {float ct=uTime*0.22;vec2 wuv=vWP.xz*0.65+vWP.y*0.22;
  float caust=smoothstep(0.5,0.92,cn(wuv*3.6+vec2(ct,-ct*0.7))*0.42+cn(wuv*7.4+vec2(-ct*0.9,ct*0.5))*0.58);
  vec3 cN=normalize(normal);vec3 cV=normalize(vViewPosition);vec3 cL=normalize(uLightDir);
  float ndl=max(dot(cN,cL),0.0);float fres=pow(1.0-max(dot(cN,cV),0.0),2.2);float gaze=max(dot(normalize(uPointerDir),cN),0.0);
  outgoingLight+=vec3(0.5,0.9,0.85)*caust*uCausticsStrength*(0.25+0.75*ndl)*(0.65+0.35*gaze)*(0.55+0.45*fres);}
  #include <output_fragment>
`);
    causticShaders.add(shader);
  };
  m.needsUpdate = true;
  return m;
}

// --- Gallery backdrop (simple white space visible through/behind the tank) ---
function buildGallery() {
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf3f3f1, roughness: 0.9, metalness: 0.0 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xe4e4e1, roughness: 0.95, metalness: 0.0 });
  const { h, d } = TANK;
  const F = FRAME_T;
  const backZ = -(d / 2 + F + 7.5);

  // Back wall (behind the tank — visible through the back glass)
  const bw = new THREE.Mesh(new THREE.PlaneGeometry(30, 16), wallMat);
  bw.position.set(0, 0.5, backZ);
  scene.add(bw);

  // Side walls
  const lw = new THREE.Mesh(new THREE.PlaneGeometry(24, 16), wallMat);
  lw.rotation.y = Math.PI / 2; lw.position.set(-10, 0.5, -4); scene.add(lw);
  const rw = lw.clone(); rw.rotation.y = -Math.PI / 2; rw.position.set(10, 0.5, -4); scene.add(rw);

  // Floor (extends beyond tank bottom)
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(30, 28), floorMat);
  fl.rotation.x = -Math.PI / 2;
  fl.position.set(0, -(h / 2 + F + 0.04), -4);
  fl.receiveShadow = true;
  scene.add(fl);

  // Ceiling
  const cl = new THREE.Mesh(new THREE.PlaneGeometry(30, 28), wallMat);
  cl.rotation.x = Math.PI / 2;
  cl.position.set(0, h / 2 + F + 4.5, -4);
  scene.add(cl);
}

// --- Glass vitrine ---
function buildVitrine() {
  const { w, h, d } = TANK;
  const F = FRAME_T;
  const G = GLASS_T;
  const hw = w / 2, hh = h / 2, hd = d / 2;

  // White outer case material
  const caseMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.0, emissive: 0xffffff, emissiveIntensity: 0.18 });

  // Aquarium glass — slight green tint; NO transmission (causes multi-transparent flickering)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x88cc99,
    transparent: true,
    opacity: 0.28,
    roughness: 0.0,
    metalness: 0.12,
    reflectivity: 0.6,
    depthWrite: false,
    side: THREE.FrontSide, // FrontSide only — camera is always outside, avoids z-fighting on inner face
  });

  // Teal interior surface material (caustics applied per wall)
  const tealBase = new THREE.MeshStandardMaterial({ color: 0x7dcccb, roughness: 0.5, metalness: 0.0 });

  // === OUTER WHITE CASE (4 bars + back cap) ===
  const caseD = d + F;
  const caseCz = -F / 2;
  const addCase = (gw, gh, gd, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, gd), caseMat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  };
  addCase(w + F * 2, F, caseD, 0, hh + F / 2, caseCz);
  addCase(w + F * 2, F, caseD, 0, -hh - F / 2, caseCz);
  addCase(F, h + F * 2, caseD, -hw - F / 2, 0, caseCz);
  addCase(F, h + F * 2, caseD, hw + F / 2, 0, caseCz);
  addCase(w + F * 2, h + F * 2, F, 0, 0, -hd - F / 2);

  // === INTERIOR TEAL WALLS (floor, ceiling, sides — caustics) ===
  const addTeal = (geo, pos, rx = 0, ry = 0, opacity = 1.0) => {
    const mat = applyCausticsOverlay(tealBase.clone());
    if (opacity < 1.0) { mat.transparent = true; mat.opacity = opacity; mat.depthWrite = false; }
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos); m.rotation.x = rx; m.rotation.y = ry;
    m.receiveShadow = true; scene.add(m);
  };

  addTeal(new THREE.PlaneGeometry(w, d), [0, -hh + G, 0], -Math.PI / 2);        // floor
  addTeal(new THREE.PlaneGeometry(w, d), [0, hh - G, 0], Math.PI / 2);           // ceiling
  addTeal(new THREE.PlaneGeometry(d, h), [-hw + G, 0, 0], 0, Math.PI / 2);       // left
  addTeal(new THREE.PlaneGeometry(d, h), [hw - G, 0, 0], 0, -Math.PI / 2);       // right
  // Back wall: semi-transparent so gallery space shows through
  addTeal(new THREE.PlaneGeometry(w, h), [0, 0, -hd + G], 0, 0, 0.72);           // back (72% opaque)

  // === GLASS PANELS (BoxGeometry for visible thickness) ===
  const addGlass = (geo, pos, ro = 2) => {
    const m = new THREE.Mesh(geo, glassMat.clone());
    m.position.set(...pos); m.renderOrder = ro; scene.add(m);
  };

  // Front glass (main viewing panel)
  addGlass(new THREE.BoxGeometry(w, h, G), [0, 0, hd - G / 2], 4);
  // Back glass removed — teal back wall (opacity 0.72) already handles this depth;
  // two transparent surfaces at same z caused sorting flicker
  // Side/top/bottom glass strips — renderOrder 3 (after teal walls=0, before front glass=4)
  addGlass(new THREE.BoxGeometry(G, h, d), [-hw + G / 2, 0, 0], 3); // left
  addGlass(new THREE.BoxGeometry(G, h, d), [hw - G / 2, 0, 0], 3);  // right
  addGlass(new THREE.BoxGeometry(w, G, d), [0, hh - G / 2, 0], 3);  // top
  addGlass(new THREE.BoxGeometry(w, G, d), [0, -hh + G / 2, 0], 3); // bottom
}

buildGallery();
buildVitrine();

// --- Shadow receiver plane (ShadowMaterial renders only the shadow cast by the GLB model) ---
const shadowFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(TANK.w, TANK.d),
  new THREE.ShadowMaterial({ opacity: 0.45, transparent: true, depthWrite: false }),
);
shadowFloor.rotation.x = -Math.PI / 2;
shadowFloor.position.y = -(TANK.h / 2) + GLASS_T + 0.03;
shadowFloor.receiveShadow = true;
shadowFloor.renderOrder = 3;
scene.add(shadowFloor);

// --- Shark ---
let sharkRoot = new THREE.Group();
scene.add(sharkRoot);

function setSharkObject(object3d, applyCaustics = true) {
  scene.remove(sharkRoot);
  sharkRoot = object3d;
  sharkRoot.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (applyCaustics) child.material = applyCausticsOverlay(child.material);
    }
  });
  scene.add(sharkRoot);
}

const loader = new GLTFLoader();
loader.load(
  "/great_white_shark__megalodon.glb",
  (gltf) => {
    const model = gltf.scene;
    model.scale.setScalar(0.2);
    model.rotation.y = Math.PI / 2;
    setSharkObject(model, false);
  },
  undefined,
  (err) => console.error("Shark load error:", err),
);

let baseSharkY = 0;
let swimPhase = 0;

// --- Resize ---
let perfDpr = 2;
let lastFrames = [];
let perfCheckAcc = 0;

function resize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const viewAspect = vw / vh;
  let cssW = vw, cssH = vh;
  if (viewAspect > TARGET_ASPECT) cssW = vh * TARGET_ASPECT;
  else cssH = vw / TARGET_ASPECT;
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  const pr = Math.min(window.devicePixelRatio, perfDpr);
  const wPx = Math.max(1, Math.floor(cssW * pr));
  const hPx = Math.max(1, Math.floor(cssH * pr));
  renderer.setSize(wPx, hPx, false);
  camera.aspect = wPx / hPx;
  camera.updateProjectionMatrix();
}

function updatePerfDpr(dt) {
  perfCheckAcc += dt;
  if (perfCheckAcc < 0.5) return;
  perfCheckAcc = 0;
  lastFrames.push(dt);
  if (lastFrames.length > 24) lastFrames.shift();
  if (lastFrames.length < 24) return;
  const avg = lastFrames.reduce((a, b) => a + b, 0) / lastFrames.length;
  if (avg > 1 / 45 && perfDpr > 1) { perfDpr = Math.max(1, perfDpr - 0.25); resize(); }
  else if (avg < 1 / 58 && perfDpr < 2) { perfDpr = Math.min(2, perfDpr + 0.25); resize(); }
}

function updatePointerFromEvent(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  pointerNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointerNdc, camera);
  pointerDir.copy(raycaster.ray.direction).normalize();
}

window.addEventListener("pointermove", (e) => updatePointerFromEvent(e.clientX, e.clientY));
window.addEventListener("touchstart", (e) => { if (e.touches[0]) updatePointerFromEvent(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
window.addEventListener("touchmove", (e) => { if (e.touches[0]) updatePointerFromEvent(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
window.addEventListener("resize", resize);
resize();
updatePointerFromEvent(window.innerWidth / 2, window.innerHeight / 2);

// --- Render loop ---
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  lightDir.copy(spot.target.position).sub(spot.position).normalize();
  for (const s of causticShaders) s.uniforms.uTime.value = t;

  swimPhase += dt * 0.085;
  const r = 2.1;
  const x = Math.sin(swimPhase) * r * 0.32;
  const z = Math.cos(swimPhase * 0.7) * r * 0.45 - 0.6;
  const y = baseSharkY + Math.sin(swimPhase * 0.5) * 0.18;

  sharkRoot.position.set(x, y, z);
  sharkRoot.rotation.y = Math.sin(swimPhase * 0.35) * 0.22 + Math.PI / 2;
  sharkRoot.rotation.z = Math.sin(swimPhase * 0.28) * 0.05;
  sharkRoot.rotation.x = Math.sin(swimPhase * 0.2) * 0.035;
  sharkRoot.rotation.y += Math.atan2(pointerDir.x, pointerDir.z) * THREE.MathUtils.lerp(0.04, 0.12, 0.5 + 0.5 * Math.sin(t * 0.3));

  renderer.render(scene, camera);
  updatePerfDpr(dt);
}

animate();

function requestAppFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.();
}
canvas.addEventListener("dblclick", requestAppFullscreen);
window.addEventListener("keydown", (e) => { if (e.code === "KeyF") requestAppFullscreen(); });
setTimeout(() => hint.classList.add("fade"), 6000);
