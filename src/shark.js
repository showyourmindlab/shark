import * as THREE from "three";

/**
 * Low-poly procedural shark for gallery piece; replace with GLB when available.
 * @param {THREE.Material} material
 * @returns {THREE.Group}
 */
export function createProceduralShark(material) {
  const group = new THREE.Group();

  const add = (geom, pos, rot = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(geom, material);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  add(
    new THREE.CylinderGeometry(0.45, 0.65, 2.2, 8, 2, false),
    [0, 0, 0],
    [0, 0, Math.PI / 2],
  );

  add(new THREE.ConeGeometry(0.38, 1.1, 8), [1.45, 0, 0], [0, 0, -Math.PI / 2]);

  add(new THREE.ConeGeometry(0.5, 1.4, 8), [-1.55, 0.1, 0], [0, 0, Math.PI / 2]);

  add(new THREE.ConeGeometry(0.35, 0.85, 4), [-0.15, 0.72, 0], [Math.PI / 2, 0, 0]);

  const pecGeom = new THREE.BoxGeometry(0.08, 0.45, 0.9);
  add(pecGeom.clone(), [0.35, -0.35, 0.55], [0.35, -0.25, 0]);
  add(pecGeom, [0.35, -0.35, -0.55], [0.35, 0.25, 0]);

  group.userData.boundingRadius = 2.8;
  return group;
}
