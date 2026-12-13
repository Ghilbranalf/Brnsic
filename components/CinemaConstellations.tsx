"use client";

import { useEffect, useRef } from "react";
import {
  BufferGeometry,
  CanvasTexture,
  Group,
  LineBasicMaterial,
  LineSegments,
  OrthographicCamera,
  Points,
  PointsMaterial,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { createCinemaBeat, readPackagedBeat } from "@/lib/cinema-beat";

const constellations = [
  [[0.035, 0.26], [0.072, 0.18], [0.147, 0.20], [0.19, 0.13], [0.255, 0.16]],
  [[0.10, 0.72], [0.06, 0.63], [0.035, 0.70], [0.062, 0.79], [0.10, 0.72], [0.16, 0.79]],
  [[0.72, 0.23], [0.78, 0.16], [0.827, 0.22], [0.884, 0.13], [0.94, 0.19]],
];

function createStarTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const context = canvas.getContext("2d");
  if (!context) return null;

  const glow = context.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, "#fff");
  glow.addColorStop(0.18, "#fff");
  glow.addColorStop(0.45, "#ffffff60");
  glow.addColorStop(1, "#ffffff00");
  context.fillStyle = glow;
  context.fillRect(0, 0, 32, 32);
  return new CanvasTexture(canvas);
}

type BeatPosition = { trackId: string; position: number };

export default function CinemaConstellations({ audio, getPackagedTrackPosition, getYoutubeBeatPosition }: {
  audio: HTMLAudioElement | null;
  getPackagedTrackPosition: (seconds: number) => BeatPosition | null;
  getYoutubeBeatPosition: () => BeatPosition | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2", { alpha: true, powerPreference: "low-power" });
    if (!context) return;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, context, alpha: true });
    } catch {
      return;
    }

    const scene = new Scene();
    const sky = new Group();
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 4;
    scene.add(sky);
    renderer.setClearAlpha(0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
    container.appendChild(canvas);

    const starTexture = createStarTexture();
    const nodes = constellations.map((path) =>
      path.map(([x, y]) => new Vector3(x * 2 - 1, 1 - y * 2, 0)),
    );
    const lines = new BufferGeometry().setFromPoints(
      nodes.flatMap((path) => path.slice(1).flatMap((end, index) => [path[index], end])),
    );
    const stars = new BufferGeometry().setFromPoints(nodes.flat());
    const dust = new BufferGeometry().setFromPoints(Array.from({ length: 76 }, (_, index) =>
      new Vector3(((index * 0.618034 + 0.09) % 1) * 2 - 1, ((index * 0.754878 + 0.12) % 1) * 2 - 1, -0.05),
    ));

    const lineMaterial = new LineBasicMaterial({ color: "#e9eaff", transparent: true, opacity: 0.33, depthWrite: false });
    const starMaterial = new PointsMaterial({ color: "#fff6e9", map: starTexture, size: 8, sizeAttenuation: false, transparent: true, opacity: 0.82, depthWrite: false });
    const dustMaterial = new PointsMaterial({ color: "#f3f4ff", map: starTexture, size: 4, sizeAttenuation: false, transparent: true, opacity: 0.43, depthWrite: false });
    sky.add(new LineSegments(lines, lineMaterial), new Points(stars, starMaterial), new Points(dust, dustMaterial));

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const cinema = container.closest<HTMLElement>(".brnsic-cinema");
    let beat: ReturnType<typeof createCinemaBeat> = null;
    const connectBeat = () => {
      if (!audio || motion.matches || document.hidden) return;
      beat ??= createCinemaBeat(audio);
      beat?.connect();
    };
    const disconnectBeat = () => beat?.disconnect();
    function readBeat(time: number) {
      const youtube = getYoutubeBeatPosition();
      if (youtube) return readPackagedBeat(youtube.trackId, youtube.position);
      if (beat) return beat.read(time);
      if (!audio || audio.paused || audio.seeking || audio.muted || audio.volume === 0 ||
          audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return 0;
      const track = getPackagedTrackPosition(audio.currentTime);
      return track ? readPackagedBeat(track.trackId, track.position) : 0;
    }
    let aspect = 1;
    let previousFrame = -Infinity;
    const draw = () => renderer.render(scene, camera);
    const resize = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!width || !height) return;
      aspect = width / height;
      camera.left = -aspect;
      camera.right = aspect;
      camera.updateProjectionMatrix();
      sky.scale.x = aspect;
      renderer.setSize(width, height, false);
      draw();
    };
    const animate = (time: number) => {
      if (time - previousFrame < 66) return;
      previousFrame = time;
      const response = readBeat(time) * (cinema?.dataset.mode === "lyrics-only" ? 0.38 : 1);
      const scale = 1 + response * 0.008;
      sky.scale.set(aspect * scale, scale, 1);
      sky.position.x = Math.sin(time / 6800) * 0.018 * aspect;
      sky.position.y = Math.cos(time / 8200) * 0.012;
      starMaterial.opacity = 0.77 + Math.sin(time / 3100) * 0.045 + response * 0.16;
      starMaterial.size = 8 + response * 0.65;
      lineMaterial.opacity = 0.33 + response * 0.07;
      draw();
    };
    const updateMotion = () => {
      const animateSky = !motion.matches && !document.hidden;
      renderer.setAnimationLoop(animateSky ? animate : null);
      if (animateSky) connectBeat();
      else {
        beat?.dispose();
        beat = null;
      }
      if (motion.matches) {
        sky.position.set(0, 0, 0);
        sky.scale.set(aspect, 1, 1);
        starMaterial.opacity = 0.82;
        starMaterial.size = 8;
        lineMaterial.opacity = 0.33;
        draw();
      }
    };

    resize();
    updateMotion();
    window.addEventListener("resize", resize);
    motion.addEventListener("change", updateMotion);
    document.addEventListener("visibilitychange", updateMotion);
    audio?.addEventListener("playing", connectBeat);
    audio?.addEventListener("pause", disconnectBeat);
    audio?.addEventListener("emptied", disconnectBeat);
    audio?.addEventListener("ended", disconnectBeat);
    cinema?.addEventListener("pointerdown", connectBeat);
    cinema?.addEventListener("keydown", connectBeat);

    return () => {
      window.removeEventListener("resize", resize);
      motion.removeEventListener("change", updateMotion);
      document.removeEventListener("visibilitychange", updateMotion);
      audio?.removeEventListener("playing", connectBeat);
      audio?.removeEventListener("pause", disconnectBeat);
      audio?.removeEventListener("emptied", disconnectBeat);
      audio?.removeEventListener("ended", disconnectBeat);
      cinema?.removeEventListener("pointerdown", connectBeat);
      cinema?.removeEventListener("keydown", connectBeat);
      renderer.setAnimationLoop(null);
      beat?.dispose();
      [lines, stars, dust, lineMaterial, starMaterial, dustMaterial].forEach((resource) => resource.dispose());
      starTexture?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [audio, getPackagedTrackPosition, getYoutubeBeatPosition]);

  return <div ref={containerRef} className="brnsic-cinema-constellations" aria-hidden="true" />;
}
