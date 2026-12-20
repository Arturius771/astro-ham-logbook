import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { Vec3 } from '../lib/frames';
import { latLonToVector } from '../lib/frames';

type LandTopology = Topology<{ land: GeometryCollection }>;
const topo = land110m as unknown as LandTopology;

/** Land polygons as arrays of rings of [lon, lat]. */
export function landPolygons(): [number, number][][][] {
  const fc = feature(topo, topo.objects.land);
  const polys: [number, number][][][] = [];
  for (const f of fc.features) {
    const g = f.geometry;
    if (g.type === 'Polygon') polys.push(g.coordinates as [number, number][][]);
    else if (g.type === 'MultiPolygon') polys.push(...(g.coordinates as [number, number][][][]));
  }
  return polys;
}

/** Coastlines as polylines on a sphere of the given radius (Earth-fixed frame). */
export function coastlines(radius: number): Vec3[][] {
  const m = mesh(topo, topo.objects.land);
  return (m.coordinates as [number, number][][]).map((line) =>
    line.map(([lon, lat]) => {
      const v = latLonToVector(lat, lon);
      return [v[0] * radius, v[1] * radius, v[2] * radius] as Vec3;
    }),
  );
}

/**
 * Draw land onto an equirectangular canvas (x: lon −180…180, y: lat 90…−90).
 * Rings are unwrapped across the antimeridian and drawn at three offsets;
 * rings that encircle a pole are closed through that pole.
 */
export function drawLand(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fill: string,
  glow: string,
): void {
  const sx = width / 360;
  const sy = height / 180;
  const rings: [number, number][][][] = landPolygons().map((poly) =>
    poly.map((ring) => {
      const out: [number, number][] = [];
      let prev = ring[0][0];
      let shift = 0;
      for (const [lon, lat] of ring) {
        const d = lon - prev;
        if (d > 180) shift -= 360;
        else if (d < -180) shift += 360;
        prev = lon;
        out.push([lon + shift, lat]);
      }
      const span = out[out.length - 1][0] - out[0][0];
      if (Math.abs(span) > 180) {
        const meanLat = out.reduce((s, p) => s + p[1], 0) / out.length;
        const pole = meanLat < 0 ? -90 : 90;
        out.push([out[out.length - 1][0], pole], [out[0][0], pole]);
      }
      return out;
    }),
  );

  const path = new Path2D();
  for (const offset of [-360, 0, 360]) {
    for (const poly of rings) {
      for (const ring of poly) {
        ring.forEach(([lon, lat], i) => {
          const x = (lon + offset + 180) * sx;
          const y = (90 - lat) * sy;
          if (i === 0) path.moveTo(x, y);
          else path.lineTo(x, y);
        });
        path.closePath();
      }
    }
  }
  ctx.save();
  ctx.fillStyle = fill;
  ctx.shadowColor = glow;
  ctx.shadowBlur = 6;
  ctx.fill(path, 'evenodd');
  ctx.restore();
}
