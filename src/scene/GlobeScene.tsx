import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { WORLD_TO_THREE_ROTATION } from '../lib/frames';
import { Earth } from './Earth';
import { Sky } from './Sky';
import { Orbits } from './Orbits';
import { usePalette } from './palette';

export function GlobeScene() {
  const palette = usePalette();
  return (
    <Canvas
      flat
      camera={{ position: [0, 1.2, 4], fov: 45, near: 0.01, far: 1000 }}
      gl={{ preserveDrawingBuffer: true, antialias: true }}
      data-testid="globe-canvas"
    >
      <color attach="background" args={[palette.bg]} />
      <Sky palette={palette} />
      <group rotation={WORLD_TO_THREE_ROTATION}>
        <Earth palette={palette} />
        <Orbits palette={palette} />
      </group>
      <OrbitControls makeDefault enablePan minDistance={1.2} maxDistance={60} />
    </Canvas>
  );
}
