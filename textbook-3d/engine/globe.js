// globe.js: the dark-variant clay globe shared by IB DS network/data chapters.
// Matte clay sphere, land as ~9k instanced clay dots (one draw call), a soft rim of
// atmosphere, a studio floor shadow. Helpers turn lat/lon into points and great-circle arcs.
import * as THREE from 'three';
import { contactShadow } from './stage.js';

export const PALETTE = {
  clay: 0x2A3142, land: 0x56617A, blue: 0x2F6FEB, amber: 0xF2A33A, teal: 0x2BB3A3, red: 0xE5484D, cable: 0x7A88A6,
};

export function latLonToVec3(lat, lon, r = 1, out = new THREE.Vector3()) {
  const phi = (90 - lat) * Math.PI / 180, theta = (lon + 180) * Math.PI / 180;
  return out.set(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

// Great-circle arc between two lat/lon points, lifted into a gentle arch.
export function arcCurve(a, b, { lift = 0.02, base = 1.004, arch = 0.06, segments = 48 } = {}) {
  const va = latLonToVec3(a.lat, a.lon, 1), vb = latLonToVec3(b.lat, b.lon, 1);
  const angle = va.angleTo(vb);
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const v = slerp(va, vb, angle, t);
    const h = base + Math.sin(Math.PI * t) * (lift + angle * arch);
    pts.push(v.multiplyScalar(h));
  }
  return new THREE.CatmullRomCurve3(pts);
}
function slerp(a, b, angle, t) {
  if (angle < 1e-6) return a.clone();
  const s = Math.sin(angle);
  return a.clone().multiplyScalar(Math.sin((1 - t) * angle) / s).add(b.clone().multiplyScalar(Math.sin(t * angle) / s));
}

export async function createGlobe(stage, { dotsUrl, floorY = -1.32 } = {}) {
  const root = new THREE.Group();     // stays still (floor, shadow)
  const globe = new THREE.Group();    // turns to face the camera for each shot
  root.add(globe);
  stage.scene.add(root);

  // Clay sphere
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(1, 96, 64),
    new THREE.MeshPhysicalMaterial({ color: PALETTE.clay, roughness: 0.62, metalness: 0, clearcoat: 0.1, clearcoatRoughness: 0.6, sheen: 0.4, sheenColor: new THREE.Color(0x3a4560), sheenRoughness: 0.8 }),
  );
  sphere.castShadow = true;
  globe.add(sphere);

  // Land dots (instanced)
  const data = await fetch(dotsUrl).then((r) => r.json());
  const n = data.count;
  const dotGeo = new THREE.CircleGeometry(0.0072, 6);
  const dotMat = new THREE.MeshStandardMaterial({ color: PALETTE.land, roughness: 0.7, emissive: 0x1b2232, emissiveIntensity: 0.6 });
  const dots = new THREE.InstancedMesh(dotGeo, dotMat, n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), z = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < n; i++) {
    latLonToVec3(data.d[2 * i] / 100, data.d[2 * i + 1] / 100, 1.0015, p);
    q.setFromUnitVectors(z, p.clone().normalize());
    m4.compose(p, q, s); dots.setMatrixAt(i, m4);
  }
  dots.instanceMatrix.needsUpdate = true;
  globe.add(dots);

  // Atmosphere: soft fresnel rim (not neon: low strength, blue-grey)
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.06, 64, 48), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { color: { value: new THREE.Color(0x6f95e8) }, strength: { value: 0.38 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 color; uniform float strength; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 3.0); float a = smoothstep(0.0, 1.0, f) * strength; gl_FragColor = vec4(color * a, a); }`,
  }));
  root.add(atmo);

  // Studio floor: real soft shadow + contact shadow
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.38 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = floorY; floor.receiveShadow = true;
  root.add(floor);
  const cs = contactShadow(1.05, 0.6); cs.position.y = floorY + 0.001; root.add(cs);

  // Orientation: bring (lat, lon) to face a camera that sits `elev` degrees above the equator.
  function orient(lat, lon, elev = 0) {
    const v = latLonToVec3(lat, lon, 1);
    const yaw = Math.atan2(-v.x, v.z);
    globe.rotation.set((lat - elev) * Math.PI / 180, yaw, 0, 'XYZ');
  }

  return { root, globe, sphere, dots, atmo, floor, orient, latLonToVec3, arcCurve };
}
