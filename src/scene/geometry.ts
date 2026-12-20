import * as THREE from 'three';
import { latLonToVector, raDecToVector, type Vec3 } from '../lib/frames';

/** LineSegments geometry from polylines of world-frame points. */
export function polylinesGeometry(lines: Vec3[][]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const line of lines) {
    for (let i = 0; i < line.length - 1; i++) pos.push(...line[i], ...line[i + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** Circle of constant Dec (or latitude) on a sphere of given radius. */
export function parallel(decDeg: number, radius: number, steps = 180): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const v = raDecToVector((i / steps) * 360, decDeg);
    pts.push([v[0] * radius, v[1] * radius, v[2] * radius]);
  }
  return pts;
}

/** Great semicircle of constant RA (or longitude) from pole to pole. */
export function meridian(raDeg: number, radius: number, steps = 90): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const v = raDecToVector(raDeg, -90 + (i / steps) * 180);
    pts.push([v[0] * radius, v[1] * radius, v[2] * radius]);
  }
  return pts;
}

/**
 * Sphere whose vertices follow latLonToVector exactly (world frame, Z-up),
 * with u = (lon + 180) / 360 and v = (lat + 90) / 180 for equirectangular textures.
 */
export function latLonSphere(radius: number, lonSteps = 128, latSteps = 64): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= latSteps; j++) {
    const lat = -90 + (j / latSteps) * 180;
    for (let i = 0; i <= lonSteps; i++) {
      const lon = -180 + (i / lonSteps) * 360;
      const v = latLonToVector(lat, lon);
      pos.push(v[0] * radius, v[1] * radius, v[2] * radius);
      uv.push(i / lonSteps, j / latSteps);
    }
  }
  const row = lonSteps + 1;
  for (let j = 0; j < latSteps; j++) {
    for (let i = 0; i < lonSteps; i++) {
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      pos.map((p) => p / radius),
      3,
    ),
  );
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Great-circle arc between two RA/Dec positions (degrees) on a sphere, about one point per degree. */
export function greatCircleArc(ra1: number, dec1: number, ra2: number, dec2: number, radius: number): Vec3[] {
  const a = new THREE.Vector3(...raDecToVector(ra1, dec1));
  const b = new THREE.Vector3(...raDecToVector(ra2, dec2));
  const angle = a.angleTo(b);
  const axis = new THREE.Vector3().crossVectors(a, b);
  if (axis.lengthSq() < 1e-20) return [a.multiplyScalar(radius).toArray() as Vec3];
  axis.normalize();
  const steps = Math.max(1, Math.ceil(angle / (Math.PI / 180)));
  const pts: Vec3[] = [];
  for (let s = 0; s <= steps; s++)
    pts.push(
      a
        .clone()
        .applyAxisAngle(axis, (angle * s) / steps)
        .multiplyScalar(radius)
        .toArray() as Vec3,
    );
  return pts;
}
