import { useRef, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, Environment, Text, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { GeneratedLayout, Zone, FurnitureItem, Wall } from '../types';

interface Props {
  layout: GeneratedLayout;
}

export default function Scene3D({ layout }: Props) {
  const fp = layout.floor_plan;
  const cx = (fp.boundary.min_point.x + fp.boundary.max_point.x) / 2;
  const cy = (fp.boundary.min_point.y + fp.boundary.max_point.y) / 2;
  const maxDim = Math.max(
    fp.boundary.max_point.x - fp.boundary.min_point.x,
    fp.boundary.max_point.y - fp.boundary.min_point.y,
  );

  return (
    <Canvas shadows dpr={[1, 2]} className="w-full h-full" gl={{ antialias: true }}>
      <PerspectiveCamera
        makeDefault
        position={[cx + maxDim * 0.6, maxDim * 0.8, cy + maxDim * 0.6]}
        fov={50}
        near={0.1}
        far={1000}
      />
      <OrbitControls
        target={[cx, 0, cy]}
        maxPolarAngle={Math.PI / 2.1}
        minDistance={5}
        maxDistance={maxDim * 2}
        enableDamping
        dampingFactor={0.05}
      />

      <ambientLight intensity={0.5} />
      <directionalLight
        position={[cx + 20, 30, cy + 20]}
        intensity={1.2}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
      />
      <directionalLight position={[cx - 15, 20, cy - 15]} intensity={0.4} />
      <hemisphereLight args={['#B0C4DE', '#808080', 0.4]} />

      <FloorMesh fp={fp} />
      <WallsMesh walls={fp.walls} height={fp.floor_height || 3} />
      {layout.zones.map((zone, i) => (
        <ZoneMesh key={i} zone={zone} />
      ))}
      {layout.zones.flatMap((zone) =>
        zone.furniture.map((f, j) => <FurnitureMesh key={`${zone.name}-f-${j}`} item={f} />),
      )}

      <gridHelper args={[maxDim * 2, maxDim * 2, '#E2E8F0', '#F1F5F9']} position={[cx, -0.01, cy]} />
    </Canvas>
  );
}

function FloorMesh({ fp }: { fp: GeneratedLayout['floor_plan'] }) {
  const w = fp.boundary.max_point.x - fp.boundary.min_point.x;
  const h = fp.boundary.max_point.y - fp.boundary.min_point.y;
  const cx = (fp.boundary.min_point.x + fp.boundary.max_point.x) / 2;
  const cy = (fp.boundary.min_point.y + fp.boundary.max_point.y) / 2;

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.01, cy]} receiveShadow>
      <planeGeometry args={[w, h]} />
      <meshStandardMaterial color="#F1F5F9" roughness={0.8} />
    </mesh>
  );
}

function WallsMesh({ walls, height }: { walls: Wall[]; height: number }) {
  return (
    <group>
      {walls.map((wall, i) => {
        const dx = wall.end.x - wall.start.x;
        const dy = wall.end.y - wall.start.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len < 0.01) return null;
        const angle = Math.atan2(dy, dx);
        const mx = (wall.start.x + wall.end.x) / 2;
        const my = (wall.start.y + wall.end.y) / 2;
        const th = wall.thickness || 0.15;
        const h = wall.is_exterior ? height : height * 0.85;

        return (
          <mesh
            key={i}
            position={[mx, h / 2, my]}
            rotation={[0, -angle, 0]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[len, h, th]} />
            <meshStandardMaterial
              color={wall.is_exterior ? '#94A3B8' : '#CBD5E1'}
              roughness={0.6}
              transparent
              opacity={wall.is_exterior ? 0.9 : 0.6}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function ZoneMesh({ zone }: { zone: Zone }) {
  const w = zone.boundary.max_point.x - zone.boundary.min_point.x;
  const h = zone.boundary.max_point.y - zone.boundary.min_point.y;
  const cx = (zone.boundary.min_point.x + zone.boundary.max_point.x) / 2;
  const cy = (zone.boundary.min_point.y + zone.boundary.max_point.y) / 2;

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0.005, cy]} receiveShadow>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial color={zone.color} roughness={0.9} transparent opacity={0.7} />
      </mesh>
      <mesh position={[cx, 0.01, cy - h / 2 + 0.3]}>
        <Text
          fontSize={0.4}
          color="#475569"
          anchorX="center"
          anchorY="middle"
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.02, 0]}
        >
          {zone.name}
        </Text>
      </mesh>
    </group>
  );
}

function FurnitureMesh({ item }: { item: FurnitureItem }) {
  const color = item.color || '#808080';
  const rot = (item.rotation || 0) * (Math.PI / 180);

  const getGeometry = () => {
    switch (item.furniture_type) {
      case 'chair':
      case 'bean_bag':
        return (
          <group position={[item.position.x, item.height / 2, item.position.y]} rotation={[0, -rot, 0]}>
            <mesh castShadow>
              <cylinderGeometry args={[item.width / 2.5, item.width / 2, item.height * 0.4, 12]} />
              <meshStandardMaterial color={color} roughness={0.5} />
            </mesh>
            {item.furniture_type === 'chair' && (
              <mesh position={[0, item.height * 0.3, -item.depth / 3]} castShadow>
                <boxGeometry args={[item.width * 0.8, item.height * 0.5, 0.08]} />
                <meshStandardMaterial color={color} roughness={0.5} />
              </mesh>
            )}
          </group>
        );

      case 'plant':
        return (
          <group position={[item.position.x, 0, item.position.y]}>
            <mesh position={[0, item.height * 0.2, 0]} castShadow>
              <cylinderGeometry args={[item.width / 3, item.width / 2.5, item.height * 0.4, 8]} />
              <meshStandardMaterial color="#795548" roughness={0.8} />
            </mesh>
            <mesh position={[0, item.height * 0.6, 0]} castShadow>
              <sphereGeometry args={[item.width / 1.8, 8, 8]} />
              <meshStandardMaterial color={color} roughness={0.9} />
            </mesh>
          </group>
        );

      case 'phone_booth_pod':
        return (
          <group position={[item.position.x, item.height / 2, item.position.y]}>
            <mesh castShadow>
              <boxGeometry args={[item.width, item.height, item.depth]} />
              <meshStandardMaterial color={color} roughness={0.3} transparent opacity={0.85} />
            </mesh>
          </group>
        );

      case 'tv_screen':
      case 'whiteboard':
        return (
          <mesh
            position={[item.position.x, (item.position.z || 1) + item.height / 2, item.position.y]}
            rotation={[0, -rot, 0]}
            castShadow
          >
            <boxGeometry args={[item.width, item.height, item.depth]} />
            <meshStandardMaterial
              color={item.furniture_type === 'tv_screen' ? '#212121' : '#FAFAFA'}
              roughness={0.2}
            />
          </mesh>
        );

      case 'refrigerator':
        return (
          <group position={[item.position.x, item.height / 2, item.position.y]} rotation={[0, -rot, 0]}>
            <mesh castShadow>
              <boxGeometry args={[item.width, item.height, item.depth]} />
              <meshStandardMaterial color={color} roughness={0.4} metalness={0.3} />
            </mesh>
          </group>
        );

      default:
        return (
          <mesh
            position={[item.position.x, item.height / 2, item.position.y]}
            rotation={[0, -rot, 0]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[item.width, item.height, item.depth]} />
            <meshStandardMaterial color={color} roughness={0.6} />
          </mesh>
        );
    }
  };

  return getGeometry();
}
