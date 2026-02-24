import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import {
  ContactShadows,
  Environment,
  OrbitControls,
  useGLTF,
} from '@react-three/drei';
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

type SuitModelProps = {
  jacketColor: string;
};

type Swatch = {
  name: string;
  hex: string;
};

const SWATCHES: Swatch[] = [
  { name: 'Midnight Black', hex: '#111111' },
  { name: 'Navy Blue', hex: '#1B2A49' },
  { name: 'Charcoal Grey', hex: '#36454F' },
  { name: 'Burgundy', hex: '#4B0012' },
];

const JACKET_HINTS = ['jacket', 'coat', 'blazer'];
const NON_JACKET_HINTS = [
  'pants',
  'shoe',
  'boot',
  'arm',
  'glove',
  'tie',
  'turtleneck',
  'hand',
];
const MODEL_PATH = '/suit.glb';

const isColorMaterial = (
  material: THREE.Material,
): material is THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial => {
  return 'color' in material;
};

function SuitModel({ jacketColor }: SuitModelProps) {
  const { scene } = useGLTF(MODEL_PATH);
  const clonedScene = useMemo(() => clone(scene) as THREE.Group, [scene]);

  const jacketMaterialsRef = useRef<
    Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>
  >([]);
  const targetColorRef = useRef(new THREE.Color(jacketColor));

  const { position, uniformScale } = useMemo(() => {
    clonedScene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(clonedScene);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const height = Math.max(size.y, 0.001);
    const desiredHeight = 2.2;
    const scale = desiredHeight / height;

    return {
      position: new THREE.Vector3(
        -center.x * scale,
        -bounds.min.y * scale,
        -center.z * scale,
      ),
      uniformScale: scale,
    };
  }, [clonedScene]);

  useEffect(() => {
    targetColorRef.current.set(jacketColor);
  }, [jacketColor]);

  useEffect(() => {
    const scored = new Map<
      THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
      number
    >();

    clonedScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;

      obj.castShadow = true;
      obj.receiveShadow = true;
      console.log(`[Suit Mesh] ${obj.name}`);

      const meshName = obj.name.toLowerCase();
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      const meshBounds = new THREE.Box3().setFromObject(obj);
      const meshSize = meshBounds.getSize(new THREE.Vector3());
      const meshCenter = meshBounds.getCenter(new THREE.Vector3());

      for (const material of materials) {
        if (!material || !isColorMaterial(material)) continue;

        const materialName = (material.name ?? '').toLowerCase();
        const mapName = (material.map?.name ?? '').toLowerCase();
        const id = `${meshName} ${materialName} ${mapName}`;

        let score = 0;
        if (JACKET_HINTS.some((hint) => id.includes(hint))) score += 10;
        if (id.includes('coat_d')) score += 20;
        if (NON_JACKET_HINTS.some((hint) => id.includes(hint))) score -= 8;
        if (meshCenter.y > 0.9) score += 2;
        if (meshSize.y > 1.0) score += 2;

        const prev = scored.get(material) ?? Number.NEGATIVE_INFINITY;
        if (score > prev) scored.set(material, score);
      }
    });

    const ranked = Array.from(scored.entries()).sort((a, b) => b[1] - a[1]);
    const topScore = ranked[0]?.[1] ?? Number.NEGATIVE_INFINITY;
    const selected = ranked
      .filter(([, score]) => score >= topScore - 1 && score > 0)
      .map(([material]) => material);

    jacketMaterialsRef.current = selected.length > 0 ? selected : ranked.slice(0, 1).map(([m]) => m);

    // Ensure color swatches visibly affect the jacket for the pitch demo.
    jacketMaterialsRef.current.forEach((material) => {
      if (material.map) {
        material.userData.originalMap ??= material.map;
        material.map = null;
      }
      material.needsUpdate = true;
    });
  }, [clonedScene]);

  useFrame((_, delta) => {
    const damping = 1 - Math.exp(-8 * delta);
    for (const material of jacketMaterialsRef.current) {
      material.color.lerp(targetColorRef.current, damping);
    }
  });

  return (
    <group
      position={[position.x, position.y, position.z]}
      scale={uniformScale}
    >
      <primitive object={clonedScene} />
    </group>
  );
}

function Scene({ jacketColor }: SuitModelProps) {
  return (
    <Canvas
      className="h-full w-full"
      shadows
      dpr={[1, 2]}
      camera={{ position: [0.6, 1.28, 3.45], fov: 40 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <color attach="background" args={['#0D0F14']} />
      <ambientLight intensity={0.42} />
      <directionalLight
        castShadow
        intensity={1.5}
        position={[5, 8, 4]}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0001}
      />
      <directionalLight intensity={0.45} position={[-4, 3, -3]} />

      <Suspense fallback={null}>
        <Environment preset="city" />
        <SuitModel jacketColor={jacketColor} />
      </Suspense>

      <ContactShadows
        position={[0, 0.01, 0]}
        opacity={0.38}
        blur={2.5}
        far={4}
        scale={3.8}
        color="#000000"
      />

      <OrbitControls
        makeDefault
        enablePan
        panSpeed={0.45}
        minDistance={2.2}
        maxDistance={5.2}
        minPolarAngle={Math.PI / 4.2}
        maxPolarAngle={Math.PI / 1.6}
        target={[0, 1.1, 0]}
      />
    </Canvas>
  );
}

export default function App() {
  const [jacketColor, setJacketColor] = useState(SWATCHES[0].hex);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0A0C11] text-white">
      <Scene jacketColor={jacketColor} />

      <aside className="absolute right-6 top-1/2 z-10 w-[320px] -translate-y-1/2 rounded-2xl border border-white/15 bg-black/35 p-6 shadow-2xl backdrop-blur-xl">
        <h1 className="text-lg font-semibold tracking-wide">
          Trinity Clothiers - Custom Preview
        </h1>

        <p className="mt-5 text-xs uppercase tracking-[0.2em] text-white/65">
          Jacket Color
        </p>

        <div className="mt-3 grid grid-cols-3 gap-3">
          {SWATCHES.map((swatch) => {
            const isActive = jacketColor === swatch.hex;
            return (
              <button
                key={swatch.hex}
                type="button"
                aria-label={swatch.name}
                title={swatch.name}
                onClick={() => setJacketColor(swatch.hex)}
                className={[
                  'group flex h-16 items-end justify-center rounded-xl border p-2 transition-all duration-200',
                  isActive
                    ? 'border-white/95 ring-2 ring-white/70'
                    : 'border-white/20 hover:border-white/55',
                ].join(' ')}
              >
                <span
                  className="h-full w-full rounded-md"
                  style={{ backgroundColor: swatch.hex }}
                />
              </button>
            );
          })}
        </div>
      </aside>
    </main>
  );
}

useGLTF.preload(MODEL_PATH);
