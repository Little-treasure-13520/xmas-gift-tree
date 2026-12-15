import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeGlowTexture } from '../utils/canvas.js';

let GLOW_TEX = null;
function glowTexture() {
  if (!GLOW_TEX) GLOW_TEX = makeGlowTexture(256);
  return GLOW_TEX;
}

/** 礼物盒蝴蝶结 */
function makeGiftBow(size, ribbonMaterial) {
  const g = new THREE.Group();
  const loopGeo = new THREE.TorusGeometry(size * 0.16, size * 0.05, 7, 18, Math.PI * 1.55);
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(loopGeo, ribbonMaterial);
    loop.position.set(side * size * 0.13, size * 0.03, 0);
    loop.rotation.z = side > 0 ? -0.3 : Math.PI + 0.3;
    loop.scale.set(1, 0.8, 0.55);
    loop.rotation.y = side * 0.3;
    g.add(loop);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(size * 0.07, 12, 10), ribbonMaterial);
  knot.scale.set(1, 1.05, 0.9);
  g.add(knot);
  for (const side of [-1, 1]) {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(size * 0.07, size * 0.34, size * 0.02), ribbonMaterial);
    tail.position.set(side * size * 0.1, -size * 0.2, size * 0.02);
    tail.rotation.z = side * 0.32;
    tail.rotation.x = -0.2;
    g.add(tail);
  }
  return g;
}

/**
 * 精致礼物盒（盒身 + 可打开盒盖 + 丝带 + 蝴蝶结 + 可选小锁 + 内部金光）
 */
export function createGiftBox({
  size = 1,
  bodyColor = '#a61b32',
  ribbonColor = '#ffd700',
  withLock = false,
  bodyMaterial = null,
  ribbonMaterial = null,
  roughness = 0.42,
}) {
  const group = new THREE.Group();
  const bodyMat =
    bodyMaterial ||
    new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness,
      metalness: 0.18,
      envMapIntensity: 0.9,
    });
  const ribbonMat =
    ribbonMaterial ||
    new THREE.MeshPhysicalMaterial({
      color: ribbonColor,
      roughness: 0.3,
      metalness: 0.35,
      clearcoat: 0.5,
      clearcoatRoughness: 0.3,
      sheen: 0.7,
      sheenColor: new THREE.Color(ribbonColor).lerp(new THREE.Color('#ffffff'), 0.4),
    });
  const goldMat = new THREE.MeshStandardMaterial({
    color: ribbonColor,
    roughness: 0.25,
    metalness: 1.0,
    envMapIntensity: 1.3,
  });

  const bodyW = size * 0.9;
  const bodyH = size * 0.68;
  const bodyD = size * 0.9;
  const bodyGeo = new RoundedBoxGeometry(bodyW, bodyH, bodyD, 3, size * 0.055);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = bodyH / 2;
  body.userData = { kind: 'gift' };
  group.add(body);

  // 盒身丝带
  const band = size * 0.13;
  const bandT = size * 0.012;
  const band1 = new THREE.Mesh(new THREE.BoxGeometry(band, bodyH + 0.002, bodyD + bandT), ribbonMat);
  band1.position.y = bodyH / 2;
  const band2 = new THREE.Mesh(new THREE.BoxGeometry(bodyW + bandT, bodyH + 0.002, band), ribbonMat);
  band2.position.y = bodyH / 2;
  band1.userData = { kind: 'gift' };
  band2.userData = { kind: 'gift' };
  group.add(band1, band2);

  // 可打开的盒盖
  const lid = new THREE.Group();
  lid.position.y = bodyH;
  group.add(lid);
  const lidH = size * 0.16;
  const lidMesh = new THREE.Mesh(
    new RoundedBoxGeometry(bodyW * 1.055, lidH, bodyD * 1.055, 3, size * 0.05),
    bodyMat
  );
  lidMesh.position.y = lidH / 2;
  lidMesh.userData = { kind: 'gift' };
  lid.add(lidMesh);
  // 盒盖丝带
  const lidBand1 = new THREE.Mesh(new THREE.BoxGeometry(band, lidH + 0.002, bodyD * 1.055 + bandT), ribbonMat);
  lidBand1.position.y = lidH / 2;
  const lidBand2 = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 1.055 + bandT, lidH + 0.002, band), ribbonMat);
  lidBand2.position.y = lidH / 2;
  lidBand1.userData = { kind: 'gift' };
  lidBand2.userData = { kind: 'gift' };
  lid.add(lidBand1, lidBand2);

  // 蝴蝶结
  const bow = makeGiftBow(size, ribbonMat);
  bow.position.y = lidH + size * 0.02;
  bow.userData = { kind: 'gift' };
  bow.traverse((o) => {
    if (o.isMesh) o.userData = { kind: 'gift' };
  });
  lid.add(bow);

  // 盒内金光（默认隐藏）
  const glowMat = new THREE.SpriteMaterial({
    map: glowTexture(),
    color: new THREE.Color(ribbonColor),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.y = bodyH + 0.05;
  glow.scale.setScalar(size * 2.6);
  glow.renderOrder = 7;
  group.add(glow);

  // 接触阴影
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(size * 1.9, size * 1.9),
    new THREE.MeshBasicMaterial({
      map: glowTexture(),
      color: 0x000000,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.NormalBlending,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  shadow.renderOrder = 0;
  group.add(shadow);

  // 小锁
  let lock = null;
  if (withLock) {
    lock = new THREE.Group();
    const lockBody = new THREE.Mesh(new RoundedBoxGeometry(size * 0.18, size * 0.2, size * 0.07, 2, size * 0.02), goldMat);
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(size * 0.075, size * 0.018, 6, 14, Math.PI), goldMat);
    shackle.position.y = size * 0.1;
    const keyhole = new THREE.Mesh(
      new THREE.CylinderGeometry(size * 0.017, size * 0.017, size * 0.02, 8),
      new THREE.MeshBasicMaterial({ color: 0x1a1208 })
    );
    keyhole.rotation.x = Math.PI / 2;
    keyhole.position.z = size * 0.038;
    lock.add(lockBody, shackle, keyhole);
    lock.position.set(0, bodyH * 0.45, bodyD / 2 + size * 0.02);
    lock.traverse((o) => (o.userData = { kind: 'gift' }));
    group.add(lock);
  }

  group.userData = {
    kind: 'gift',
    lid,
    body,
    bow,
    glow,
    glowMat,
    lock,
    lockHome: lock ? lock.position.clone() : null,
    bodyMat,
    ribbonMat,
    goldMat,
    size,
    shadow,
    baseLidY: lid.position.y,
    baseLidRot: 0,
  };
  group.traverse((o) => {
    if (o.isMesh && !o.userData.kind) o.userData.kind = 'gift';
  });
  return group;
}

export { glowTexture };
