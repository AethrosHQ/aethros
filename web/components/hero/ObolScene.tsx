"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { springStep } from "@/lib/motion";
import { haloMap, obverseMaps, reedingMap, reverseMaps, type FaceMaps } from "./obol-textures";

/** Scroll progress through the hero (0 → 1), written by a ScrollTrigger outside the canvas. */
export type HeroScroll = { p: number };

const R = 1;
/** Coin placement in world units; HeroStage mirrors these for the static fallback image. */
const WIDE = { x: 1.8, y: 0.97, s: 0.84 };
const COMPACT = { x: 0, y: 1.15, s: 0.55 };
const H = 0.085;
const FACE_R = 0.885;

function lipGeometry() {
  // Profile from the face's edge out over the raised rim, down the bevel and back on the reverse.
  const pts = [
    [FACE_R, H * 0.7],
    [0.905, H * 1.02],
    [0.968, H * 1.02],
    [0.997, H * 0.62],
    [R, 0],
    [0.997, -H * 0.62],
    [0.968, -H * 1.02],
    [0.905, -H * 1.02],
    [FACE_R, -H * 0.7],
  ]
    // Lathe profiles run bottom to top for outward-facing normals.
    .reverse()
    .map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 160);
  g.rotateX(Math.PI / 2);
  return g;
}

function Coin({ scroll, compact, onReady }: { scroll: HeroScroll; compact: boolean; onReady: () => void }) {
  const outer = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const [front, setFront] = useState<FaceMaps | null>(null);
  const back = useMemo(() => {
    const fam = getComputedStyle(document.documentElement).getPropertyValue("--font-display").trim() || "sans-serif";
    return reverseMaps(fam);
  }, []);
  const reed = useMemo(() => reedingMap(), []);
  const halo = useMemo(() => haloMap(), []);
  const lip = useMemo(() => lipGeometry(), []);
  const band = useMemo(() => {
    const g = new THREE.CylinderGeometry(R * 1.001, R * 1.001, H * 1.0, 160, 1, true);
    g.rotateX(Math.PI / 2);
    return g;
  }, []);
  const disc = useMemo(() => new THREE.CircleGeometry(FACE_R, 128), []);
  const gold = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#D7A54A", metalness: 1, roughness: 0.26, envMapIntensity: 1.15 }),
    [],
  );
  const edge = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#C99642",
        metalness: 1,
        roughness: 0.34,
        bumpMap: reed,
        bumpScale: 1.4,
        envMapIntensity: 1.1,
      }),
    [reed],
  );

  useEffect(() => {
    let alive = true;
    obverseMaps().then((m) => alive && setFront(m));
    return () => {
      alive = false;
    };
  }, []);

  const tilt = useRef({ x: { x: 0, v: 0 }, y: { x: 0, v: 0 } });
  const pointer = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const move = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);

  const ready = useRef(0);
  const base = compact ? COMPACT : WIDE;

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const t = state.clock.elapsedTime;
    const p = scroll.p;
    const o = outer.current;
    const s = spin.current;
    if (!o || !s) return;
    // Cursor tilt with spring smoothing.
    springStep(tilt.current.x, -pointer.current.y * 0.32, dt, 60, 14);
    springStep(tilt.current.y, pointer.current.x * 0.42, dt, 60, 14);
    // Scroll hand-off: flip, recede, rise.
    const ep = p * p * (3 - 2 * p);
    o.position.set(base.x - ep * (compact ? 0 : 0.9), base.y + Math.sin(t * 0.8) * 0.05 + ep * 0.7, -ep * 3.2);
    o.rotation.set(tilt.current.x.x + ep * Math.PI * 1.1, tilt.current.y.x, Math.sin(t * 0.37) * 0.04);
    o.scale.setScalar(base.s);
    // A gentle sway that keeps the struck face toward the viewer, and every 12 s one full,
    // eased turn on its axis (so it always comes back face first).
    const k = Math.min(1, Math.max(0, ((t % 12) - 8) / 3));
    const turn = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    s.rotation.y = 0.42 * Math.sin(t * 0.45 + 0.9) + turn * Math.PI * 2;
    if (ready.current < 3 && front) {
      ready.current++;
      if (ready.current === 3) onReady();
    }
  });

  return (
    <group ref={outer}>
      <sprite scale={[3.6, 3.6, 1]} position={[0, 0, -0.4]}>
        <spriteMaterial map={halo} color="#7FE7F2" transparent opacity={0.14} depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
      <group ref={spin}>
        <mesh geometry={lip} material={gold} />
        <mesh geometry={band} material={edge} />
        {front && (
          <mesh geometry={disc} position={[0, 0, H * 0.7]}>
            <meshStandardMaterial
              map={front.map}
              bumpMap={front.bump}
              bumpScale={5}
              metalness={1}
              roughness={0.24}
              emissiveMap={front.glow}
              emissive="#7FE7F2"
              emissiveIntensity={2.4}
              envMapIntensity={1.2}
            />
          </mesh>
        )}
        <mesh geometry={disc} position={[0, 0, -H * 0.7]} rotation={[0, Math.PI, 0]}>
          <meshStandardMaterial map={back.map} bumpMap={back.bump} bumpScale={4} metalness={0.96} roughness={0.32} envMapIntensity={1.2} />
        </mesh>
      </group>
    </group>
  );
}

const PARTICLE_VS = /* glsl */ `
uniform float uTime;
uniform float uPixel;
uniform float uLift;
attribute float aSeed;
attribute float aSpeed;
varying float vAlpha;
void main() {
  vec3 p = position;
  p.y = mod(p.y + uTime * aSpeed * (1.0 + uLift * 2.5) + 5.0, 10.0) - 5.0;
  p.x += sin(uTime * 0.3 + aSeed * 6.2831) * 0.18;
  p.z += cos(uTime * 0.23 + aSeed * 3.1) * 0.18;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float size = (0.7 + aSeed * 1.6) * uPixel;
  gl_PointSize = size * (7.0 / -mv.z);
  float edge = smoothstep(-5.0, -3.0, p.y) * (1.0 - smoothstep(3.0, 5.0, p.y));
  float depth = smoothstep(16.0, 4.0, -mv.z);
  float twinkle = 0.55 + 0.45 * sin(uTime * (1.2 + aSeed * 2.0) + aSeed * 40.0);
  vAlpha = edge * depth * twinkle * (0.3 + 0.7 * fract(aSeed * 7.13));
}`;

const PARTICLE_FS = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  a *= a;
  gl_FragColor = vec4(uColor * (0.8 + a), a * vAlpha);
}`;

function Aether({ count, scroll }: { count: number; scroll: HeroScroll }) {
  const { gl } = useThree();
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    const speed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const r = 0.4 + Math.pow(Math.random(), 0.7) * 7.5;
      const a = Math.random() * Math.PI * 2;
      pos[i * 3] = Math.cos(a) * r + 0.8;
      pos[i * 3 + 1] = Math.random() * 10 - 5;
      pos[i * 3 + 2] = Math.sin(a) * r * 0.8 - 2.2;
      seed[i] = Math.random();
      speed[i] = 0.06 + Math.random() * 0.16;
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    g.setAttribute("aSpeed", new THREE.BufferAttribute(speed, 1));
    return g;
  }, [count]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: PARTICLE_VS,
        fragmentShader: PARTICLE_FS,
        uniforms: {
          uTime: { value: 0 },
          uPixel: { value: gl.getPixelRatio() },
          uLift: { value: 0 },
          uColor: { value: new THREE.Color("#7FE7F2") },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [gl],
  );
  useFrame((s) => {
    mat.uniforms.uTime.value = s.clock.elapsedTime;
    mat.uniforms.uLift.value = scroll.p;
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

const FLOOR_FS = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 c = (vUv - 0.5) * 40.0;
  float r = length(c);
  float rings = 1.0 - smoothstep(0.0, 0.05, abs(fract(r * 0.55 - uTime * 0.04) - 0.5) - 0.44);
  float pulseR = mod(uTime * 1.4, 22.0);
  float pulse = exp(-abs(r - pulseR) * 1.6) * (1.0 - pulseR / 22.0);
  float fade = smoothstep(19.0, 2.0, r) * smoothstep(0.6, 2.4, r);
  vec3 col = mix(vec3(0.15, 0.19, 0.25), vec3(0.5, 0.9, 0.95), pulse);
  gl_FragColor = vec4(col, (rings * 0.28 + pulse * 0.22) * fade);
}`;

const SHAFT_FS = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  float x = (vUv.x - 0.5) * 2.0;
  float spread = mix(0.25, 1.0, 1.0 - vUv.y);
  float core = exp(-pow(x / spread, 2.0) * 3.0);
  float fall = smoothstep(0.0, 0.55, vUv.y) * smoothstep(1.0, 0.7, vUv.y) ;
  float flicker = 0.85 + 0.15 * sin(uTime * 0.7 + vUv.y * 6.0);
  gl_FragColor = vec4(vec3(0.75, 0.95, 1.0), core * fall * flicker * 0.085);
}`;

const PLAIN_VS = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

function Stage({ compact }: { compact: boolean }) {
  const floor = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: PLAIN_VS,
        fragmentShader: FLOOR_FS,
        uniforms: { uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  const shaft = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: PLAIN_VS,
        fragmentShader: SHAFT_FS,
        uniforms: { uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );
  useFrame((s) => {
    floor.uniforms.uTime.value = s.clock.elapsedTime;
    shaft.uniforms.uTime.value = s.clock.elapsedTime;
  });
  const cx = compact ? COMPACT.x : WIDE.x;
  return (
    <>
      <mesh material={floor} rotation={[-Math.PI / 2, 0, 0]} position={[cx, -1.85, -3]}>
        <planeGeometry args={[40, 40]} />
      </mesh>
      <mesh material={shaft} position={[cx + 0.25, 2.2, -1.2]} rotation={[0, 0, -0.1]}>
        <planeGeometry args={[2.6, 7]} />
      </mesh>
    </>
  );
}

function Environment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.85;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

function CameraRig({ scroll }: { scroll: HeroScroll }) {
  useFrame(({ camera }) => {
    const p = scroll.p;
    camera.position.z = 7.2 - p * 1.4;
    camera.position.y = 0.1 - p * 0.35;
    camera.lookAt(0, 0.1 - p * 0.2, 0);
  });
  return null;
}

export default function ObolScene({
  scroll,
  active,
  compact,
  onReady,
}: {
  scroll: HeroScroll;
  active: boolean;
  compact: boolean;
  onReady: () => void;
}) {
  return (
    <Canvas
      frameloop={active ? "always" : "never"}
      dpr={[1, 1.5]}
      camera={{ position: [0, 0.1, 7.2], fov: 30, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
      aria-hidden
    >
      <Environment />
      <CameraRig scroll={scroll} />
      <directionalLight position={[-3, 4, 5]} intensity={1.4} color="#FFE7BF" />
      <pointLight position={[3.2, 1.2, -1.5]} intensity={18} distance={9} color="#7FE7F2" />
      <pointLight position={[-2.5, -2, 3]} intensity={4} distance={10} color="#9DB4FF" />
      <Stage compact={compact} />
      <Aether count={compact ? 900 : 2600} scroll={scroll} />
      <Coin scroll={scroll} compact={compact} onReady={onReady} />
    </Canvas>
  );
}
