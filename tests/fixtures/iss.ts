import type { Vec3 } from '../../src/lib/frames';

/**
 * ISS state from NASA JSC's public ISS trajectory file (CCSDS OEM, EME2000, UTC), created
 * 2022-02-02T20:15:43: https://nasa-public-data.s3.amazonaws.com/iss-coords/2022-02-03/ISS_OEM/ISS.OEM_J2K_EPH.txt
 */
export const ISS_OEM_STATE: { epoch: string; r: Vec3; v: Vec3 } = {
  epoch: '2022-02-02T16:32:00.000Z',
  r: [3945.90438602824, 1608.09604616582, 5279.10832460567],
  v: [-2.13274726602277, 7.33835246340619, -0.63878995094017],
};

/** A contemporaneous ISS TLE (epoch 2022-02-02 16:32:10 UTC), as published that day. */
export const ISS_TLE = `ISS (ZARYA)
1 25544U 98067A   22033.68901067  .00005617  00000+0  10727-3 0  9995
2 25544  51.6448 282.6581 0006768  90.7194   6.0908 15.49740543324328`;

/** An earlier ISS TLE from the same day (epoch 2022-02-02 02:50:21 UTC). */
export const ISS_TLE_EARLIER = `ISS (ZARYA)
1 25544U 98067A   22033.11830773  .00005560  00000+0  10628-3 0  9995
2 25544  51.6445 285.4840 0006791  88.6502  62.0732 15.49733182324237`;
