// labels.js: pill labels anchored to parts (CSS2D) with optional leader lines,
// hidden automatically when the anchor point turns away to the back of an object.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const _w = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3();

export function makeLabel(html, { tone = '', lead = true, big = false, cls = '' } = {}) {
  const el = document.createElement('div');
  el.className = ['lbl', tone, lead ? 'lead' : '', big ? 'big' : '', cls].filter(Boolean).join(' ');
  const pill = document.createElement('div');
  pill.className = 'pill';
  pill.innerHTML = html;
  el.appendChild(pill);
  const obj = new CSS2DObject(el);
  obj.userData.el = el; obj.userData.pill = pill;
  obj.setText = (h) => { pill.innerHTML = h; };
  obj.setTone = (t) => { el.classList.remove('blue', 'teal', 'amber', 'red'); t && el.classList.add(t); };
  obj.show = (on = true) => { obj.userData.wanted = on; };
  obj.userData.wanted = true;
  return obj;
}

// Call every frame: hides labels whose anchor faces away from the camera
// (normal = direction from `center` to the anchor), and labels not wanted.
export function updateLabelVisibility(labels, camera, center = new THREE.Vector3()) {
  camera.getWorldPosition(_c);
  for (const l of labels) {
    l.getWorldPosition(_w);
    _n.copy(_w).sub(center).normalize();
    const toCam = _c.clone().sub(_w).normalize();
    const front = _n.dot(toCam) > 0.12;
    const show = l.userData.wanted && front;
    l.userData.el.classList.toggle('hide', !show);
    l.visible = true;
  }
}
