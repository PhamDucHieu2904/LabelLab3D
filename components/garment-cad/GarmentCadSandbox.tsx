"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EXRLoader } from "three/examples/jsm/loaders/EXRLoader.js";
import type {
  GarmentCADParams,
  GarmentFabricId,
  GarmentFitPreset,
  GarmentGender,
  GarmentMeasurementsCm,
  GarmentSurfaceMode,
  GarmentTemplateId,
  StandardSizeCode,
} from "@/lib/garment-cad/core/types";
import {
  GARMENT_FABRIC_SPECS,
  MEASUREMENT_RANGES,
  resolveMeasurements,
  STANDARD_SIZES,
} from "@/lib/garment-cad/core/grading";
import {
  buildGarmentBlueprint,
  createDefaultGarmentCADParams,
  GARMENT_CAD_TEMPLATES,
} from "@/lib/garment-cad/templates/registry";
import { compileGarmentMesh } from "@/lib/garment-cad/meshing/seam-sampler";
import { createGarmentSolverClient, type GarmentSolverClient } from "@/lib/garment-cad/physics/worker-client";
import { createGarmentMaterialSuite, type GarmentMaterialSuite } from "@/lib/garment-cad/materials/garment-materials";
import { buildGarment3DRig, type Garment3DRig } from "@/lib/garment-cad/geometry/garment-rig";
import { renderGarmentPatternSvg } from "@/lib/garment-cad/exporters/pattern-svg";
import styles from "./GarmentCadSandbox.module.css";

type ViewMode = "split" | "3d" | "2d";

interface CameraPreset {
  id: string;
  label: string;
  yawDeg: number;
  pitchDeg: number;
  dist: number;
  targetYRatio: number;
}

const CAMERA_PRESETS: readonly CameraPreset[] = [
  { id: "iso", label: "3/4", yawDeg: 26, pitchDeg: 8, dist: 1.72, targetYRatio: 0.52 },
  { id: "front", label: "Trước", yawDeg: 0, pitchDeg: 4, dist: 1.72, targetYRatio: 0.52 },
  { id: "back", label: "Sau", yawDeg: 180, pitchDeg: 4, dist: 1.72, targetYRatio: 0.52 },
  { id: "side", label: "Hông", yawDeg: 88, pitchDeg: 6, dist: 1.56, targetYRatio: 0.52 },
  { id: "collar", label: "Cổ áo", yawDeg: 16, pitchDeg: 26, dist: 0.72, targetYRatio: 0.85 },
  { id: "armhole", label: "Vai / Nách", yawDeg: 52, pitchDeg: 12, dist: 1.0, targetYRatio: 0.66 },
];

const SWATCHES = ["#f1f2f0", "#1e293b", "#1d4ed8", "#0f766e", "#b91c1c", "#ca8a04", "#334155"];

const SLIDER_SPECS: ReadonlyArray<{ key: keyof GarmentMeasurementsCm; label: string }> = [
  { key: "chestWidthCm", label: "Rộng ngực (1/2)" },
  { key: "bodyLengthCm", label: "Dài áo (HPS)" },
  { key: "shoulderWidthCm", label: "Rộng vai" },
  { key: "sleeveLengthCm", label: "Dài tay áo" },
  { key: "sleeveOpeningCm", label: "Cửa tay" },
  { key: "hemWidthCm", label: "Rộng lai / Eo" },
  { key: "armholeDepthCm", label: "Sâu vòng nách" },
  { key: "neckWidthCm", label: "Rộng cổ áo" },
  { key: "frontNeckDropCm", label: "Sâu cổ trước" },
  { key: "collarRibWidthCm", label: "Bản bo cổ" },
];

export default function GarmentCadSandbox() {
  const [params, setParams] = useState<GarmentCADParams>(() =>
    createDefaultGarmentCADParams("crewneck-tshirt"),
  );
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [sewProgress, setSewProgress] = useState<number>(1.0);
  const [playingSew, setPlayingSew] = useState<boolean>(false);
  const [activeCam, setActiveCam] = useState<string>("iso");
  const [showMesh2D, setShowMesh2D] = useState<boolean>(true);
  const [showWire3D, setShowWire3D] = useState<boolean>(false);
  const [showSeams3D, setShowSeams3D] = useState<boolean>(false);
  const [showMannequin, setShowMannequin] = useState<boolean>(false);
  const [diagPieceColors, setDiagPieceColors] = useState<boolean>(false);
  const [solving, setSolving] = useState<boolean>(false);
  const [telemetry, setTelemetry] = useState<{
    verts: number;
    tris: number;
    solveMs: number;
    maxGapMm: number;
    warmStarted: boolean;
    fps: number;
  }>({ verts: 0, tris: 0, solveMs: 0, maxGapMm: 0, warmStarted: false, fps: 60 });

  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const materialsRef = useRef<GarmentMaterialSuite | null>(null);
  const rigRef = useRef<Garment3DRig | null>(null);
  const solverClientRef = useRef<GarmentSolverClient | null>(null);
  const lastSettledRef = useRef<{ vertCount: number; templateId: string; positions: Float32Array } | null>(null);
  const sewProgressRef = useRef<number>(1.0);
  const playingSewRef = useRef<boolean>(false);
  const diagOptsRef = useRef({
    showWireframe: false,
    showSeams: false,
    showMannequin: false,
    diagnosticPieceColors: false,
  });

  useEffect(() => {
    sewProgressRef.current = sewProgress;
    rigRef.current?.setSewProgress(sewProgress);
  }, [sewProgress]);

  useEffect(() => {
    playingSewRef.current = playingSew;
  }, [playingSew]);

  useEffect(() => {
    diagOptsRef.current = {
      showWireframe: showWire3D,
      showSeams: showSeams3D,
      showMannequin,
      diagnosticPieceColors: diagPieceColors,
    };
    rigRef.current?.setDiagnosticOptions(diagOptsRef.current);
  }, [showWire3D, showSeams3D, showMannequin, diagPieceColors]);

  // Compile 2D pattern & CDT mesh synchronously (~15-35ms) for instant 2D sheet reactivity
  const compiled = useMemo(() => {
    const bp = buildGarmentBlueprint(params);
    return compileGarmentMesh(bp);
  }, [params]);

  const svg2D = useMemo(
    () =>
      renderGarmentPatternSvg(compiled, {
        showMesh: showMesh2D,
        showSeamColors: true,
        showDimensions: true,
        locale: "vi",
      }),
    [compiled, showMesh2D],
  );

  // Camera framing helper
  const applyCameraPreset = useCallback((preset: CameraPreset) => {
    setActiveCam(preset.id);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const b = rigRef.current?.bounds;
    const minY = b ? b.min.y : 0.05;
    const maxY = b ? b.max.y : 0.78;
    const ty = minY + (maxY - minY) * preset.targetYRatio;
    const yaw = (preset.yawDeg * Math.PI) / 180;
    const pitch = (preset.pitchDeg * Math.PI) / 180;
    const r = preset.dist;
    const cx = r * Math.cos(pitch) * Math.sin(yaw);
    const cy = ty + r * Math.sin(pitch);
    const cz = r * Math.cos(pitch) * Math.cos(yaw);
    ctrl.target.set(0, ty, 0);
    cam.position.set(cx, cy, cz);
    ctrl.update();
  }, []);

  // Initialize Three.js Studio Scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      32,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.04,
      20,
    );
    camera.position.set(0.70, 0.56, 1.44);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.35;
    controls.maxDistance = 3.2;
    controls.target.set(0, 0.42, 0);
    controls.update();
    controlsRef.current = controls;

    // Studio softbox lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.72);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfffaf3, 1.55);
    key.position.set(1.6, 2.4, 2.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.4;
    key.shadow.camera.far = 6.5;
    key.shadow.camera.left = -0.9;
    key.shadow.camera.right = 0.9;
    key.shadow.camera.top = 1.1;
    key.shadow.camera.bottom = -0.3;
    key.shadow.bias = -0.0004;
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.62);
    fill.position.set(-1.8, 1.1, 1.0);
    scene.add(fill);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.75);
    rimLight.position.set(0.2, 1.6, -2.1);
    scene.add(rimLight);

    // Subtle studio ground contact shadow plane
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 4),
      new THREE.ShadowMaterial({ opacity: 0.14 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    ground.receiveShadow = true;
    scene.add(ground);

    // Load shared studio softbox HDRI environment (non-blocking)
    const pmrem = new THREE.PMREMGenerator(renderer);
    let envRT: THREE.WebGLRenderTarget | null = null;
    new EXRLoader().load(
      "/environments/studio-softbox.exr",
      (exrTex) => {
        exrTex.mapping = THREE.EquirectangularReflectionMapping;
        envRT = pmrem.fromEquirectangular(exrTex);
        scene.environment = envRT.texture;
        scene.environmentIntensity = 0.65;
        exrTex.dispose();
      },
      undefined,
      () => {
        // Fallback directional + hemisphere rig is already active
      },
    );

    materialsRef.current = createGarmentMaterialSuite(createDefaultGarmentCADParams("crewneck-tshirt"));
    solverClientRef.current = createGarmentSolverClient();

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let raf = 0;
    let lastT = performance.now();
    let frameAcc = 0;
    let fpsClock = lastT;
    let sewDir = 1;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      frameAcc++;
      if (now - fpsClock >= 500) {
        const measuredFps = Math.round((frameAcc * 1000) / (now - fpsClock));
        setTelemetry((prev) => (prev.fps === measuredFps ? prev : { ...prev, fps: measuredFps }));
        frameAcc = 0;
        fpsClock = now;
      }

      if (playingSewRef.current && rigRef.current) {
        let next = sewProgressRef.current + sewDir * dt * 0.42;
        if (next >= 1) {
          next = 1;
          sewDir = -1;
        } else if (next <= 0) {
          next = 0;
          sewDir = 1;
        }
        sewProgressRef.current = next;
        rigRef.current.setSewProgress(next);
        setSewProgress(next);
      }

      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      rigRef.current?.dispose();
      rigRef.current = null;
      materialsRef.current?.dispose();
      materialsRef.current = null;
      solverClientRef.current?.dispose();
      solverClientRef.current = null;
      envRT?.dispose();
      pmrem.dispose();
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  // Sync pure material/color changes instantly without re-running XPBD cloth physics!
  useEffect(() => {
    materialsRef.current?.sync(params, {
      diagnosticPieceColors: diagPieceColors,
      doubleSided: sewProgressRef.current < 0.995,
    });
  }, [params, diagPieceColors]);

  // Solve cloth in Web Worker whenever geometry/fabric/fit/surface parameters change!
  const solveSig = useMemo(
    () =>
      JSON.stringify([
        params.templateId,
        params.gender,
        params.fitPreset,
        params.surfaceMode,
        params.fabricId,
        params.fabricGsm,
        params.chestWidthCm,
        params.bodyLengthCm,
        params.shoulderWidthCm,
        params.sleeveLengthCm,
        params.sleeveOpeningCm,
        params.hemWidthCm,
        params.armholeDepthCm,
        params.neckWidthCm,
        params.frontNeckDropCm,
        params.backNeckDropCm,
        params.collarRibWidthCm,
        params.meshSpacingCm,
      ]),
    [params],
  );

  useEffect(() => {
    const client = solverClientRef.current;
    const scene = sceneRef.current;
    const materials = materialsRef.current;
    if (!client || !scene || !materials) return;

    let cancelled = false;
    setSolving(true);

    const prev = lastSettledRef.current;
    const canWarmStart =
      prev !== null &&
      prev.templateId === compiled.blueprint.templateId &&
      prev.vertCount === compiled.vertCount;

    client
      .solve(compiled, {
        warmStartPositions: canWarmStart ? prev!.positions : null,
        keyframeCount: 16,
      })
      .then((result) => {
        if (cancelled) return;
        lastSettledRef.current = {
          templateId: compiled.blueprint.templateId,
          vertCount: compiled.vertCount,
          positions: result.settledPositions,
        };

        if (rigRef.current) {
          scene.remove(rigRef.current.root);
          rigRef.current.dispose();
        }
        const rig = buildGarment3DRig(compiled, result, materials, compiled.blueprint.params);
        rig.setDiagnosticOptions(diagOptsRef.current);
        rig.setSewProgress(sewProgressRef.current);
        scene.add(rig.root);
        rigRef.current = rig;

        setTelemetry((t) => ({
          ...t,
          verts: compiled.vertCount,
          tris: compiled.triCount,
          solveMs: result.telemetry.solveMs,
          maxGapMm: result.telemetry.maxSeamGapMm,
          warmStarted: result.telemetry.warmStarted,
        }));
        setSolving(false);
      })
      .catch((err) => {
        if (err instanceof Error && (err.message === "SUPERSEDED" || err.message === "DISPOSED")) {
          return;
        }
        if (!cancelled) setSolving(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solveSig]);

  const switchTemplate = (templateId: GarmentTemplateId) => {
    lastSettledRef.current = null;
    setParams(createDefaultGarmentCADParams(templateId));
  };

  const applyGender = (gender: GarmentGender) => {
    const sz: StandardSizeCode = params.sizeCode === "custom" ? "M" : params.sizeCode;
    const m = resolveMeasurements(sz, params.fitPreset, gender);
    setParams((p) => ({ ...p, gender, sizeCode: sz, ...m }));
  };

  const applySize = (size: StandardSizeCode) => {
    const m = resolveMeasurements(size, params.fitPreset, params.gender);
    setParams((p) => ({ ...p, sizeCode: size, ...m }));
  };

  const applyFit = (fitPreset: GarmentFitPreset) => {
    const sz: StandardSizeCode = params.sizeCode === "custom" ? "M" : params.sizeCode;
    const m = resolveMeasurements(sz, fitPreset, params.gender);
    setParams((p) => ({ ...p, fitPreset, sizeCode: sz, ...m }));
  };

  const updateMeasure = (key: keyof GarmentMeasurementsCm, value: number) => {
    setParams((p) => ({ ...p, [key]: value, sizeCode: "custom" }));
  };

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.brand}>
          <span className={styles.badge}>PHASE 1 KERNEL</span>
          <span className={styles.title}>Garment-CAD 2.0 — 2D Dieline → Sewn XPBD Cloth Engine</span>
        </div>

        <div className={styles.telemetry}>
          <span className={styles.statChip}>
            {telemetry.verts.toLocaleString()} verts · {telemetry.tris.toLocaleString()} tris
          </span>
          <span className={`${styles.statChip} ${styles.statChipGood}`}>
            Seam Gap: {telemetry.maxGapMm.toFixed(3)} mm
          </span>
          <span className={styles.statChip}>
            Solve: {telemetry.solveMs} ms {telemetry.warmStarted ? "(Warm)" : "(Cold)"}
          </span>
          <span className={`${styles.statChip} ${styles.statChipGood}`}>
            {telemetry.fps} FPS (0% CPU Idle)
          </span>
        </div>
      </header>

      <div className={styles.main}>
        <aside className={styles.sidebar}>
          <div className={styles.section}>
            <span className={styles.sectionTitle}>Mẫu Rập 2D (Cùng 1 Engine)</span>
            <div className={styles.grid2}>
              {GARMENT_CAD_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className={`${styles.btn} ${params.templateId === tpl.id ? styles.btnActive : ""}`}
                  onClick={() => switchTemplate(tpl.id)}
                >
                  {tpl.shortNameVi}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.section}>
            <span className={styles.sectionTitle}>Giới tính · Form · Bề mặt</span>
            <div className={styles.grid2}>
              {(["male", "female"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`${styles.btn} ${params.gender === g ? styles.btnActive : ""}`}
                  onClick={() => applyGender(g)}
                >
                  {g === "male" ? "Nam (Male)" : "Nữ (Female)"}
                </button>
              ))}
            </div>

            <div className={styles.grid4}>
              {(["slim", "regular", "oversized", "boxy"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`${styles.btn} ${styles.btnSmall} ${params.fitPreset === f ? styles.btnActive : ""}`}
                  onClick={() => applyFit(f)}
                >
                  {f}
                </button>
              ))}
            </div>

            <div className={styles.grid7}>
              {STANDARD_SIZES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`${styles.btn} ${styles.btnSmall} ${params.sizeCode === s ? styles.btnActive : ""}`}
                  onClick={() => applySize(s)}
                >
                  {s}
                </button>
              ))}
            </div>

            <div className={styles.grid2}>
              {(["wrinkled", "smooth"] as GarmentSurfaceMode[]).map((sm) => (
                <button
                  key={sm}
                  type="button"
                  className={`${styles.btn} ${params.surfaceMode === sm ? styles.btnActive : ""}`}
                  onClick={() => setParams((p) => ({ ...p, surfaceMode: sm }))}
                >
                  {sm === "wrinkled" ? "Nếp vải thật" : "Phẳng (Steamed)"}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.section}>
            <span className={styles.sectionTitle}>Chất liệu & Màu mảnh rập</span>
            <select
              className={styles.select}
              value={params.fabricId}
              onChange={(e) => {
                const nextId = e.target.value as GarmentFabricId;
                const spec = GARMENT_FABRIC_SPECS.find((f) => f.id === nextId);
                setParams((p) => ({ ...p, fabricId: nextId, fabricGsm: spec?.gsm ?? p.fabricGsm }));
              }}
            >
              {GARMENT_FABRIC_SPECS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nameVi}
                </option>
              ))}
            </select>

            <div className={styles.sliderRow}>
              <div className={styles.sliderHeader}>
                <span>Định lượng vải (GSM)</span>
                <span className={styles.sliderVal}>{params.fabricGsm} GSM</span>
              </div>
              <input
                className={styles.range}
                type="range"
                min={130}
                max={340}
                step={10}
                value={params.fabricGsm}
                onChange={(e) => setParams((p) => ({ ...p, fabricGsm: Number(e.target.value) }))}
              />
            </div>

            <div className={styles.swatchRow}>
              {SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Body color ${hex}`}
                  className={`${styles.swatch} ${params.baseColor === hex ? styles.swatchActive : ""}`}
                  style={{ background: hex }}
                  onClick={() => setParams((p) => ({ ...p, baseColor: hex }))}
                />
              ))}
            </div>

            <label className={styles.checkRow}>
              <input
                type="checkbox"
                checked={params.contrastSleeves}
                onChange={(e) => setParams((p) => ({ ...p, contrastSleeves: e.target.checked }))}
              />
              Phối màu riêng tay áo (Raglan / Thể thao)
            </label>
            <label className={styles.checkRow}>
              <input
                type="checkbox"
                checked={params.contrastCollar}
                onChange={(e) => setParams((p) => ({ ...p, contrastCollar: e.target.checked }))}
              />
              Phối màu riêng bo cổ
            </label>
          </div>

          <div className={styles.section}>
            <span className={styles.sectionTitle}>Chẩn đoán CAD 3D / 2D</span>
            <label className={styles.checkRow}>
              <input type="checkbox" checked={showMesh2D} onChange={(e) => setShowMesh2D(e.target.checked)} />
              Hiện lưới tam giác CDT trên rập 2D
            </label>
            <label className={styles.checkRow}>
              <input type="checkbox" checked={showWire3D} onChange={(e) => setShowWire3D(e.target.checked)} />
              Hiện Wireframe trên áo 3D
            </label>
            <label className={styles.checkRow}>
              <input type="checkbox" checked={showSeams3D} onChange={(e) => setShowSeams3D(e.target.checked)} />
              Hiện đường may 3D (Seam Graph)
            </label>
            <label className={styles.checkRow}>
              <input
                type="checkbox"
                checked={diagPieceColors}
                onChange={(e) => setDiagPieceColors(e.target.checked)}
              />
              Tô màu phân biệt từng mảnh rập
            </label>
            <label className={styles.checkRow}>
              <input
                type="checkbox"
                checked={showMannequin}
                onChange={(e) => setShowMannequin(e.target.checked)}
              />
              Hiện khung Ghost-Mannequin SDF
            </label>
          </div>

          <div className={styles.section}>
            <span className={styles.sectionTitle}>Thông số Dieline 2D (cm)</span>
            {SLIDER_SPECS.map((s) => {
              const range = MEASUREMENT_RANGES[s.key];
              const val = params[s.key];
              return (
                <div key={s.key} className={styles.sliderRow}>
                  <div className={styles.sliderHeader}>
                    <span>{s.label}</span>
                    <span className={styles.sliderVal}>{val.toFixed(1)} cm</span>
                  </div>
                  <input
                    className={styles.range}
                    type="range"
                    min={range.min}
                    max={range.max}
                    step={range.step}
                    value={val}
                    onChange={(e) => updateMeasure(s.key, Number(e.target.value))}
                  />
                </div>
              );
            })}
          </div>
        </aside>

        <section className={styles.workspace}>
          <div className={styles.viewports}>
            {viewMode !== "3d" && (
              <div className={styles.pane2d}>
                <div className={styles.paneHeader}>
                  <span>
                    Rập 2D 1:1 ({compiled.sheet.sheetWidthCm.toFixed(0)} × {compiled.sheet.sheetHeightCm.toFixed(0)} cm ·{" "}
                    {compiled.pieces.length} mảnh · {compiled.seamGroups.length} đường may)
                  </span>
                  <span>Diện tích: {compiled.sheet.totalAreaSqM} m²</span>
                </div>
                <div className={styles.svgWrap} dangerouslySetInnerHTML={{ __html: svg2D }} />
              </div>
            )}

            <div className={styles.pane3d} style={{ display: viewMode === "2d" ? "none" : "block" }}>
              <div ref={mountRef} className={styles.canvasMount} />
              {solving && <div className={styles.solvingPill}>Đang may vải XPBD (Worker)...</div>}
            </div>
          </div>

          <footer className={styles.bottomDock}>
            <div className={styles.sewControl}>
              <button
                type="button"
                className={`${styles.btn} ${playingSew ? styles.btnActive : ""}`}
                onClick={() => setPlayingSew((v) => !v)}
              >
                {playingSew ? "Dừng" : "May 3D"}
              </button>
              <span className={styles.sewLabel}>Rập 0%</span>
              <input
                className={styles.range}
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={sewProgress}
                onChange={(e) => {
                  setPlayingSew(false);
                  setSewProgress(Number(e.target.value));
                }}
              />
              <span className={styles.sewLabel}>{Math.round(sewProgress * 100)}%</span>
            </div>

            <div className={styles.dockGroup}>
              {(["3d", "split", "2d"] as ViewMode[]).map((vm) => (
                <button
                  key={vm}
                  type="button"
                  className={`${styles.btn} ${viewMode === vm ? styles.btnActive : ""}`}
                  onClick={() => setViewMode(vm)}
                >
                  {vm === "3d" ? "3D" : vm === "split" ? "Song song" : "Rập 2D"}
                </button>
              ))}
            </div>

            <div className={styles.dockGroup}>
              {CAMERA_PRESETS.map((cp) => (
                <button
                  key={cp.id}
                  type="button"
                  className={`${styles.btn} ${activeCam === cp.id ? styles.btnActive : ""}`}
                  onClick={() => applyCameraPreset(cp)}
                >
                  {cp.label}
                </button>
              ))}
            </div>
          </footer>
        </section>
      </div>
    </div>
  );
}
