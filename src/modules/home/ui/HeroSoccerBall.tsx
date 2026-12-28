'use client';

import { Html } from '@react-three/drei';
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';
import { createRef, useCallback, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import {
  INNER_NODE_COUNT,
  OUTER_NODE_COUNT,
  type HeroVerifiedPlayer,
} from '@modules/home/model/heroVerifiedPlayer';
import HeroPlayerAvatar from '@modules/home/ui/HeroPlayerAvatar';

type HeroSoccerBallProps = {
  players: HeroVerifiedPlayer[];
  onReady?: () => void;
};

type NodeKind = 'outer' | 'inner';

type NodeSpec = {
  id: string;
  kind: NodeKind;
  position: [number, number, number];
  size: number;
};

const NETWORK_SCALE = 0.72;
const OUTER_RADIUS = 3.34;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const RIM_COLOR = '#F9BDAF';
const CORE_COLOR = '#FFF7F2';
const PRIMARY_COLOR = '#F0815B';
const PLUM_COLOR = '#744D7C';
const AVATAR_OFFSET = 0.1;
const DRAG_SENSITIVITY = 0.0062;
const TOUCH_DRAG_SENSITIVITY = 0.0074;
const ROTATION_DAMPING = 4.8;
const AUTO_ROTATION_DELAY = 0.9;
const AUTO_ROTATION_RAMP = 1.15;
const MIN_ROTATION_X = -0.72;
const MAX_ROTATION_X = 0.44;

const NETWORK_LINE_VERTEX_SHADER = `
  varying float vFrontness;

  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    float cameraDepth = -viewPosition.z;
    vFrontness = 1.0 - smoothstep(7.4, 14.2, cameraDepth);
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const NETWORK_LINE_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFrontness;

  void main() {
    float depthAlpha = mix(0.12, 1.0, smoothstep(0.05, 0.92, vFrontness));
    gl_FragColor = vec4(uColor, uOpacity * depthAlpha);
  }
`;

const RIM_VERTEX_SHADER = `
  varying vec3 vNormal;
  varying vec3 vViewDirection;

  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDirection = normalize(-viewPosition.xyz);
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const RIM_FRAGMENT_SHADER = `
  varying vec3 vNormal;
  varying vec3 vViewDirection;

  void main() {
    float fresnel = pow(1.0 - max(dot(vNormal, vViewDirection), 0.0), 2.35);
    vec3 peach = vec3(0.941, 0.506, 0.357);
    vec3 plum = vec3(0.329, 0.031, 0.435);
    vec3 rimColor = mix(peach, plum, smoothstep(0.35, 1.0, fresnel));
    gl_FragColor = vec4(rimColor, fresnel * 0.13);
  }
`;

type RotationInteraction = {
  active: boolean;
  pointerId: number | null;
  pointerType: string;
  lastX: number;
  lastY: number;
  lastTimestamp: number;
  velocityX: number;
  velocityY: number;
  idleTime: number;
};

function toTuple(vector: THREE.Vector3): [number, number, number] {
  return [vector.x, vector.y, vector.z];
}

function mulberry32(initialSeed: number) {
  let value = initialSeed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let next = Math.imul(value ^ (value >>> 15), value | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

function nodeShowcaseScore(node: NodeSpec) {
  const [x, y, z] = node.position;
  const radius = Math.max(Math.sqrt(x * x + y * y + z * z), 1);
  const frontness = (z / radius + 1) / 2;
  const verticalFocus = 1 - Math.min(Math.abs(y) / radius, 1);
  const horizontalFocus = 1 - Math.min(Math.abs(x) / radius, 1);
  const outerBonus = node.kind === 'outer' ? 1.15 : 0;
  const sizeBonus = node.size * 3.4;

  return outerBonus + frontness * 2.5 + verticalFocus * 0.7 + horizontalFocus * 0.35 + sizeBonus;
}

function orderNodesForShowcase(nodes: NodeSpec[]) {
  return [...nodes].sort((left, right) => {
    const scoreDifference = nodeShowcaseScore(right) - nodeShowcaseScore(left);
    if (scoreDifference !== 0) return scoreDifference;
    return left.id.localeCompare(right.id);
  });
}

function createOuterNodes() {
  return Array.from({ length: OUTER_NODE_COUNT }, (_, index) => {
    const progress = index / OUTER_NODE_COUNT;
    const y = 1 - progress * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = GOLDEN_ANGLE * index;
    const wave = 1 + Math.sin(index * 0.55) * 0.028;
    const position = new THREE.Vector3(
      Math.cos(theta) * radius,
      y,
      Math.sin(theta) * radius
    ).multiplyScalar(OUTER_RADIUS * wave);

    return {
      id: `outer-${index}`,
      kind: 'outer' as const,
      position: toTuple(position),
      size: index % 6 === 0 ? 0.046 : 0.034,
    };
  });
}

function createInnerNodes() {
  const random = mulberry32(0x2f8a1c4d);

  return Array.from({ length: INNER_NODE_COUNT }, (_, index) => {
    const progress = index / INNER_NODE_COUNT;
    const y = 1 - progress * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = GOLDEN_ANGLE * index * 1.18 + Math.sin(index * 0.61) * 0.75;
    const base = new THREE.Vector3(Math.cos(theta) * radius, y, Math.sin(theta) * radius);
    const depth = THREE.MathUtils.lerp(1.55, 2.45, 0.35 + random() * 0.65);
    const wobble = new THREE.Vector3(
      Math.sin(index * 0.92) * 0.3,
      Math.cos(index * 1.31) * 0.22,
      Math.sin(index * 0.58 + 1.4) * 0.28
    );
    const position = base.multiplyScalar(depth).add(wobble);

    return {
      id: `inner-${index}`,
      kind: 'inner' as const,
      position: toTuple(position),
      size: index % 5 === 0 ? 0.04 : 0.03,
    };
  });
}

function distanceBetween(a: NodeSpec, b: NodeSpec) {
  return new THREE.Vector3(...a.position).distanceTo(new THREE.Vector3(...b.position));
}

function buildSegments(
  nodes: NodeSpec[],
  neighborCount: number,
  maxDistance: number,
  minDistance = 0
) {
  const positions: number[] = [];
  const seen = new Set<string>();

  nodes.forEach((node, index) => {
    const neighbors = nodes
      .map((candidate, candidateIndex) => ({
        candidate,
        candidateIndex,
        distance: candidateIndex === index ? Number.POSITIVE_INFINITY : distanceBetween(node, candidate),
      }))
      .filter(({ distance }) => distance >= minDistance && distance <= maxDistance)
      .sort((left, right) => left.distance - right.distance)
      .slice(0, neighborCount);

    neighbors.forEach(({ candidate, candidateIndex }) => {
      const key = index < candidateIndex ? `${index}:${candidateIndex}` : `${candidateIndex}:${index}`;
      if (seen.has(key)) return;
      seen.add(key);

      positions.push(...node.position, ...candidate.position);
    });
  });

  return new Float32Array(positions);
}

function buildBridgeSegments(innerNodes: NodeSpec[], outerNodes: NodeSpec[]) {
  const positions: number[] = [];

  innerNodes.forEach((innerNode, index) => {
    if (index % 4 !== 0) return;

    const nearestOuterNode = outerNodes
      .map((outerNode) => ({
        outerNode,
        distance: distanceBetween(innerNode, outerNode),
      }))
      .sort((left, right) => left.distance - right.distance)
      .slice(0, 1);

    nearestOuterNode.forEach(({ outerNode, distance }) => {
      if (distance > 2.35) return;
      positions.push(...innerNode.position, ...outerNode.position);
    });
  });

  return new Float32Array(positions);
}

const NETWORK_DATA = (() => {
  const outerNodes = createOuterNodes();
  const innerNodes = createInnerNodes();
  const displayNodes = orderNodesForShowcase([...outerNodes, ...innerNodes]);

  return {
    displayNodes,
    outerSegments: buildSegments(outerNodes, 2, 1.9, 0.55),
    innerSegments: buildSegments(innerNodes, 2, 2.2, 0.55),
    bridgeSegments: buildBridgeSegments(innerNodes, outerNodes),
  };
})();

function NetworkLines({
  positions,
  color,
  opacity,
  scale = 1,
}: {
  positions: Float32Array;
  color: string;
  opacity: number;
  scale?: number;
}) {
  const uniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
    }),
    [color, opacity]
  );

  return (
    <lineSegments scale={scale} renderOrder={1}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <shaderMaterial
        transparent
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={NETWORK_LINE_VERTEX_SHADER}
        fragmentShader={NETWORK_LINE_FRAGMENT_SHADER}
      />
    </lineSegments>
  );
}

function SceneReady({ onReady }: { onReady?: () => void }) {
  const hasReportedReady = useRef(false);
  const renderedFrameCount = useRef(0);

  useFrame(() => {
    renderedFrameCount.current += 1;
    if (hasReportedReady.current || renderedFrameCount.current < 2) return;
    hasReportedReady.current = true;
    onReady?.();
  });

  return null;
}

function NetworkNodes({
  players,
  htmlPortalRef,
}: Pick<HeroSoccerBallProps, 'players'> & { htmlPortalRef: RefObject<HTMLElement> }) {
  const group = useRef<THREE.Group>(null);
  const avatars = useMemo(
    () =>
      NETWORK_DATA.displayNodes.slice(0, players.length).map((node, index) => {
        const position = new THREE.Vector3(...node.position);
        position.setLength(position.length() + AVATAR_OFFSET);
        return {
          node,
          player: players[index],
          position,
          projected: new THREE.Vector3(),
          visibility: 0,
          html: createRef<HTMLDivElement>(),
        };
      }),
    [players]
  );
  const depthOrder = useMemo(() => [...avatars], [avatars]);
  const view = useMemo(() => new THREE.Matrix4(), []);
  const viewProjection = useMemo(() => new THREE.Matrix4(), []);

  useFrame(({ camera, size }) => {
    if (!group.current) return;
    group.current.updateWorldMatrix(true, false);
    view.fromArray(camera.matrixWorldInverse.elements);
    viewProjection.fromArray(camera.projectionMatrix.elements).multiply(view);

    for (const avatar of depthOrder) {
      const world = avatar.projected.copy(avatar.position).applyMatrix4(group.current.matrixWorld);
      // The camera looks down the Z axis at the center of the sphere.
      avatar.visibility = THREE.MathUtils.smoothstep(world.z / world.length(), -0.18, 0.28);
      world.applyMatrix4(viewProjection);
    }

    // Fade the rear badge when two projected positions cross during rotation.
    depthOrder.sort((a, b) => a.projected.z - b.projected.z);
    const diameter = THREE.MathUtils.clamp(size.width * 0.065, 21, 30);
    const spacing = (2 * diameter) / size.width;
    for (let index = 0; index < depthOrder.length; index++) {
      const avatar = depthOrder[index];
      const html = avatar.html.current;
      if (!html) continue;

      for (let i = 0; i < index && avatar.visibility > 0; i++) {
        const front = depthOrder[i];
        if (front.visibility < 0.5) continue;
        const dx = avatar.projected.x - front.projected.x;
        const dy = avatar.projected.y - front.projected.y;
        const distanceSq = (dx * dx + dy * dy) / (spacing * spacing);
        avatar.visibility *= THREE.MathUtils.smoothstep(distanceSq, 0.45, 1);
      }

      html.style.opacity = avatar.visibility.toFixed(3);
      html.style.visibility = avatar.visibility < 0.05 ? 'hidden' : 'visible';
      html.style.pointerEvents = avatar.visibility < 0.45 ? 'none' : 'auto';
    }
  });

  return (
    <group ref={group}>
      {avatars.map(({ node, player, position, html }) => (
        <Html
          key={node.id}
          position={toTuple(position)}
          ref={html}
          center
          portal={htmlPortalRef}
          zIndexRange={[100, 0]}
          wrapperClass="pointer-events-none hover:!z-[101] focus-within:!z-[101]"
          style={{ visibility: 'hidden' }}
        >
          <HeroPlayerAvatar player={player} inner={node.kind === 'inner'} />
        </Html>
      ))}
      {NETWORK_DATA.displayNodes.slice(players.length).map((node, index) => {
        const outer = node.kind === 'outer';
        const active = !players.length && index < 12;
        return (
          <mesh key={node.id} position={node.position}>
            <sphereGeometry args={active ? [node.size * 1.12, 10, 10] : [node.size, 8, 8]} />
            <meshStandardMaterial
              color={outer ? CORE_COLOR : active ? PRIMARY_COLOR : RIM_COLOR}
              emissive={active ? PRIMARY_COLOR : outer ? RIM_COLOR : PLUM_COLOR}
              emissiveIntensity={active ? 0.9 : outer ? 0.48 : 0.34}
              roughness={0.28}
              metalness={0.04}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function SoccerBallNetwork({
  players,
  htmlPortalRef,
}: Pick<HeroSoccerBallProps, 'players'> & { htmlPortalRef: RefObject<HTMLElement> }) {
  const rotationRef = useRef<THREE.Group | null>(null);
  const ambientMotionRef = useRef<THREE.Group | null>(null);
  const interactionRef = useRef<RotationInteraction>({
    active: false,
    pointerId: null,
    pointerType: '',
    lastX: 0,
    lastY: 0,
    lastTimestamp: 0,
    velocityX: 0,
    velocityY: 0,
    idleTime: AUTO_ROTATION_DELAY + AUTO_ROTATION_RAMP,
  });
  const handlePointerDown = useCallback((event: ThreeEvent<PointerEvent>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    event.stopPropagation();
    const interaction = interactionRef.current;
    interaction.active = true;
    interaction.pointerId = event.pointerId;
    interaction.pointerType = event.pointerType;
    interaction.lastX = event.clientX;
    interaction.lastY = event.clientY;
    interaction.lastTimestamp = event.timeStamp;
    interaction.velocityX = 0;
    interaction.velocityY = 0;
    interaction.idleTime = 0;

    const target = event.nativeEvent.target;
    if (target instanceof Element) {
      target.setPointerCapture(event.pointerId);
    }
  }, []);

  const handlePointerMove = useCallback((event: ThreeEvent<PointerEvent>) => {
    const interaction = interactionRef.current;
    const rotation = rotationRef.current;

    if (!interaction.active || interaction.pointerId !== event.pointerId || !rotation) return;

    event.stopPropagation();
    const deltaX = event.clientX - interaction.lastX;
    const deltaY = interaction.pointerType === 'touch' ? 0 : event.clientY - interaction.lastY;
    const elapsedSeconds = Math.max((event.timeStamp - interaction.lastTimestamp) / 1000, 1 / 120);
    const sensitivity =
      interaction.pointerType === 'touch' ? TOUCH_DRAG_SENSITIVITY : DRAG_SENSITIVITY;
    const rotationDeltaX = deltaY * sensitivity;
    const rotationDeltaY = deltaX * sensitivity;

    rotation.rotation.x = THREE.MathUtils.clamp(
      rotation.rotation.x + rotationDeltaX,
      MIN_ROTATION_X,
      MAX_ROTATION_X
    );
    rotation.rotation.y += rotationDeltaY;
    interaction.velocityX = THREE.MathUtils.lerp(
      interaction.velocityX,
      THREE.MathUtils.clamp(rotationDeltaX / elapsedSeconds, -4.5, 4.5),
      0.46
    );
    interaction.velocityY = THREE.MathUtils.lerp(
      interaction.velocityY,
      THREE.MathUtils.clamp(rotationDeltaY / elapsedSeconds, -4.5, 4.5),
      0.46
    );
    interaction.lastX = event.clientX;
    interaction.lastY = event.clientY;
    interaction.lastTimestamp = event.timeStamp;
    interaction.idleTime = 0;
  }, []);

  const handlePointerUp = useCallback((event: ThreeEvent<PointerEvent>) => {
    const interaction = interactionRef.current;
    if (!interaction.active || interaction.pointerId !== event.pointerId) return;

    event.stopPropagation();
    interaction.active = false;
    interaction.pointerId = null;
    interaction.idleTime = 0;

    const target = event.nativeEvent.target;
    if (target instanceof Element && target.hasPointerCapture(event.pointerId)) {
      target.releasePointerCapture(event.pointerId);
    }
  }, []);

  const handlePointerCancel = useCallback((event: ThreeEvent<PointerEvent>) => {
    const interaction = interactionRef.current;
    if (!interaction.active || interaction.pointerId !== event.pointerId) return;

    interaction.active = false;
    interaction.pointerId = null;
    interaction.velocityX = 0;
    interaction.velocityY = 0;
    interaction.idleTime = 0;
  }, []);

  useFrame((state, delta) => {
    const rotation = rotationRef.current;
    const ambientMotion = ambientMotionRef.current;
    if (!rotation || !ambientMotion) return;

    const elapsed = state.clock.getElapsedTime();
    ambientMotion.rotation.x = THREE.MathUtils.lerp(
      ambientMotion.rotation.x,
      Math.sin(elapsed * 0.38) * 0.035,
      0.04
    );
    ambientMotion.rotation.z = THREE.MathUtils.lerp(
      ambientMotion.rotation.z,
      Math.sin(elapsed * 0.26) * 0.04,
      0.04
    );

    const interaction = interactionRef.current;
    if (interaction.active) return;

    interaction.idleTime += delta;
    rotation.rotation.x = THREE.MathUtils.clamp(
      rotation.rotation.x + interaction.velocityX * delta,
      MIN_ROTATION_X,
      MAX_ROTATION_X
    );
    rotation.rotation.y += interaction.velocityY * delta;

    const damping = Math.exp(-ROTATION_DAMPING * delta);
    interaction.velocityX *= damping;
    interaction.velocityY *= damping;

    if (Math.abs(interaction.velocityX) < 0.002) interaction.velocityX = 0;
    if (Math.abs(interaction.velocityY) < 0.002) interaction.velocityY = 0;

    const autoRotationStrength = THREE.MathUtils.smoothstep(
      interaction.idleTime,
      AUTO_ROTATION_DELAY,
      AUTO_ROTATION_DELAY + AUTO_ROTATION_RAMP
    );
    rotation.rotation.y += delta * 0.12 * autoRotationStrength;
  });

  return (
    <group ref={rotationRef} rotation={[-0.18, 0, 0]}>
      <group ref={ambientMotionRef} scale={NETWORK_SCALE}>
        <mesh
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onLostPointerCapture={handlePointerCancel}
        >
          <sphereGeometry args={[3.72, 20, 20]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>

        <mesh>
          <sphereGeometry args={[3.04, 36, 36]} />
          <meshPhysicalMaterial
            color="#FFF9F6"
            transparent
            opacity={0.035}
            roughness={0.42}
            metalness={0.04}
            clearcoat={0.4}
            clearcoatRoughness={0.5}
            depthWrite={false}
          />
        </mesh>

        <mesh scale={1.018} renderOrder={2}>
          <sphereGeometry args={[3.04, 36, 36]} />
          <shaderMaterial
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            vertexShader={RIM_VERTEX_SHADER}
            fragmentShader={RIM_FRAGMENT_SHADER}
          />
        </mesh>

        <NetworkLines positions={NETWORK_DATA.outerSegments} color={RIM_COLOR} opacity={0.22} />
        <NetworkLines
          positions={NETWORK_DATA.innerSegments}
          color={PLUM_COLOR}
          opacity={0.1}
        />
        <NetworkLines
          positions={NETWORK_DATA.bridgeSegments}
          color={PRIMARY_COLOR}
          opacity={0.1}
        />

        <NetworkNodes players={players} htmlPortalRef={htmlPortalRef} />
      </group>
    </group>
  );
}

export default function HeroSoccerBall({ players, onReady }: HeroSoccerBallProps) {
  const htmlPortalRef = useRef<HTMLDivElement>(null);

  return (
    <div className="relative flex min-h-[330px] w-full items-center justify-center sm:min-h-[400px] lg:min-h-[480px]">
      <div className="pointer-events-none absolute inset-[19%] rounded-full bg-[radial-gradient(circle_at_center,rgba(240,129,91,0.1),rgba(84,8,111,0.05)_54%,rgba(255,255,255,0)_76%)] blur-2xl" />

      <div
        ref={htmlPortalRef}
        className="relative z-[1] aspect-square w-full max-w-[23rem] overflow-visible [container-type:inline-size] sm:max-w-[27rem] lg:max-w-[30rem]"
      >
        <Canvas
          dpr={[1, 1.35]}
          performance={{ min: 0.7 }}
          camera={{ position: [0, 0, 10.9], fov: 32 }}
          gl={{ alpha: true, antialias: false, powerPreference: 'low-power' }}
          className="h-full w-full"
          style={{ touchAction: 'pan-y' }}
        >
          <SceneReady onReady={onReady} />
          <ambientLight intensity={0.62} />
          <pointLight position={[6.5, 6, 8]} intensity={55} color="#fff7f3" />
          <pointLight position={[-6, -4, -7]} intensity={34} color="#dcb3ea" />
          <pointLight position={[0, 0, 6]} intensity={26} color="#f59e7b" />
          <directionalLight position={[0, 5, 4]} intensity={1.45} color="#ffffff" />
          <SoccerBallNetwork players={players} htmlPortalRef={htmlPortalRef} />
        </Canvas>
      </div>
    </div>
  );
}
