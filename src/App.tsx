import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { isFirebaseConfigured } from "./lib/firebase";

function PoolTable() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#07131c");

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 10.8, 13.2);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xb9d8ef, 0x152018, 2.1));
    const keyLight = new THREE.DirectionalLight(0xffe2b0, 3.2);
    keyLight.position.set(-4, 9, 5);
    keyLight.castShadow = true;
    scene.add(keyLight);

    const wood = new THREE.MeshStandardMaterial({ color: "#6b351b", roughness: 0.32, metalness: 0.08 });
    const felt = new THREE.MeshStandardMaterial({ color: "#087b68", roughness: 0.82 });
    const dark = new THREE.MeshStandardMaterial({ color: "#101b20", roughness: 0.6 });
    const tableBase = new THREE.Mesh(new THREE.BoxGeometry(8.3, 0.5, 14.3), wood);
    tableBase.position.y = -0.42;
    tableBase.castShadow = true;
    tableBase.receiveShadow = true;
    scene.add(tableBase);

    const playingSurface = new THREE.Mesh(new THREE.BoxGeometry(7.35, 0.16, 13.35), felt);
    playingSurface.position.y = -0.08;
    playingSurface.receiveShadow = true;
    scene.add(playingSurface);

    const railMaterial = new THREE.MeshStandardMaterial({ color: "#3b2117", roughness: 0.3 });
    const rails = [
      [8.15, 0.36, 0.48, 0, 0.16, -6.9],
      [8.15, 0.36, 0.48, 0, 0.16, 6.9],
      [0.48, 0.36, 13.35, -3.84, 0.16, 0],
      [0.48, 0.36, 13.35, 3.84, 0.16, 0],
    ];
    rails.forEach(([w, h, d, x, y, z]) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), railMaterial);
      rail.position.set(x, y, z);
      rail.castShadow = true;
      scene.add(rail);
    });

    const pocketMaterial = new THREE.MeshStandardMaterial({ color: "#020608", roughness: 0.95 });
    const pocketPositions: [number, number][] = [
      [-3.65, -6.65], [0, -6.65], [3.65, -6.65],
      [-3.65, 6.65], [0, 6.65], [3.65, 6.65],
    ];
    pocketPositions.forEach(([x, z]) => {
      const pocket = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.12, 32), pocketMaterial);
      pocket.position.set(x, 0.015, z);
      scene.add(pocket);
    });

    const ballColors = ["#f5f0e6", "#e6c22b", "#2459c7", "#d94a3d", "#6b3e91", "#e87825", "#238c62", "#9e2941", "#171717"];
    const ballGeometry = new THREE.SphereGeometry(0.23, 32, 24);
    const rack: [number, number, number][] = [
      [0, 0.22, -2.65],
      [-0.24, 0.22, -2.22], [0.24, 0.22, -2.22],
      [-0.48, 0.22, -1.79], [0, 0.22, -1.79], [0.48, 0.22, -1.79],
      [-0.72, 0.22, -1.36], [-0.24, 0.22, -1.36], [0.24, 0.22, -1.36], [0.72, 0.22, -1.36],
      [-0.96, 0.22, -0.93], [-0.48, 0.22, -0.93], [0, 0.22, -0.93], [0.48, 0.22, -0.93], [0.96, 0.22, -0.93],
    ];
    rack.forEach(([x, y, z], i) => {
      const ball = new THREE.Mesh(
        ballGeometry,
        new THREE.MeshPhysicalMaterial({
          color: ballColors[(i % 8) + 1],
          roughness: 0.16,
          metalness: 0.02,
          clearcoat: 1,
          clearcoatRoughness: 0.08,
        }),
      );
      ball.position.set(x, y, z);
      ball.castShadow = true;
      ball.receiveShadow = true;
      scene.add(ball);
    });

    const cueBall = new THREE.Mesh(
      ballGeometry,
      new THREE.MeshPhysicalMaterial({ color: "#fffdf3", roughness: 0.12, clearcoat: 1 }),
    );
    cueBall.position.set(0, 0.22, 3.5);
    cueBall.castShadow = true;
    scene.add(cueBall);

    const resize = () => {
      const width = mount.clientWidth || 1;
      const height = mount.clientHeight || 1;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div className="table-stage" ref={mountRef} aria-label="3D pool table preview" />;
}

export default function App() {
  const [nickname, setNickname] = useState("Guest Player");
  const [mode, setMode] = useState<"quick" | "private">("quick");

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Royal 8 Pool home">
          <span className="brand-mark">8</span>
          <span>ROYAL <b>POOL</b></span>
        </a>
        <div className="connection-pill"><span className="pulse-dot" /> GAME LOBBY</div>
        <button className="profile-button" type="button" onClick={() => setNickname(nickname === "Guest Player" ? "Player One" : "Guest Player")}>
          <span className="avatar">♛</span><span>{nickname}</span>
        </button>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">THE TABLE IS YOURS</p>
          <h1>Rule the<br /><em>table.</em></h1>
          <p className="hero-description">A new 3D eight-ball experience is taking shape. Sharpen your aim and get ready to challenge players online.</p>
          <div className="mode-switch" role="group" aria-label="Game mode">
            <button className={mode === "quick" ? "mode active" : "mode"} onClick={() => setMode("quick")}>Quick Match</button>
            <button className={mode === "private" ? "mode active" : "mode"} onClick={() => setMode("private")}>Private Room</button>
          </div>
          <button className="play-button" type="button" onClick={() => alert(mode === "quick" ? "Online matchmaking is coming in the next milestone." : "Private rooms are coming in the next milestone.")}>
            <span>▶</span> {mode === "quick" ? "FIND A MATCH" : "CREATE PRIVATE ROOM"}
          </button>
          <p className="status-note">{isFirebaseConfigured ? "Firebase configuration detected" : "Firebase setup pending"} · Multiplayer server in development</p>
        </div>
        <div className="table-wrap">
          <div className="table-glow" />
          <PoolTable />
          <div className="table-caption"><span>01 / PRACTICE TABLE</span><span>3D PREVIEW</span></div>
        </div>
      </section>

      <footer className="footer">
        <span>ROYAL 8 POOL</span>
        <span>BUILT FOR THE LOVE OF THE GAME</span>
        <span>ALPHA BUILD · 0.1.0</span>
      </footer>
    </main>
  );
}