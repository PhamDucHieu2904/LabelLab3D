import * as THREE from 'three';
import { BOTTLE_BACKDROP_GLSL, createBottleBackdropUniforms, updateBottleBackdropUniforms } from './bottle-backdrop';
import { buildGlassNeckTraceData, type GlassNeckTraceData, type GlassNeckTraceKind } from './glass-neck-trace-data';
import { GLASS_NECK_OPTICS_GLSL } from './glass-neck-optics';
import type { LiveLiquidOptics } from './material-adjustments';
import { liquidOpticsValues, normalizeLiquidOptics } from './liquid-adjustments';

function cloneNeckDataTex(src: THREE.DataTexture): THREE.DataTexture {
  const tex = new THREE.DataTexture(
    src.image.data as Float32Array,
    src.image.width,
    src.image.height,
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  tex.name = src.name;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function rewrapGlassNeckTrace(template: GlassNeckTraceData): GlassNeckTraceData {
  const triangles = cloneNeckDataTex(template.triangles);
  const nodes = cloneNeckDataTex(template.nodes);
  const uvs = cloneNeckDataTex(template.uvs);
  return {
    ...template,
    triangles,
    nodes,
    uvs,
    dispose() {
      triangles.dispose();
      nodes.dispose();
      uvs.dispose();
    },
  };
}

// Pool preparation clones share geometries. Active & parked models share live GPU DataTextures
// until the final owner disposes; CPU BVH float arrays remain WeakMap-cached on the geometry
// so re-acquiring never rebuilds the 24k-triangle BVH tree.
const traceCache = new WeakMap<THREE.BufferGeometry, Map<string, { data: GlassNeckTraceData; owners: number }>>();
const cpuTraceCache = new WeakMap<THREE.BufferGeometry, Map<string, GlassNeckTraceData>>();

function acquireGlassNeckTrace(
  root: THREE.Object3D,
  select: (mesh: THREE.Mesh, material: THREE.Material) => GlassNeckTraceKind | undefined,
) {
  root.updateMatrixWorld(true);
  const rootInverse = root.matrixWorld.clone().invert();
  const localToRoot = new THREE.Matrix4();
  const parts: string[] = [];
  let first: THREE.BufferGeometry | undefined;
  root.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const pos = node.geometry.getAttribute('position');
    if (!pos) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    const kinds = materials.map(material => select(node, material) ?? 0);
    if (!kinds.some(Boolean)) return;
    first ??= node.geometry;
    localToRoot.multiplyMatrices(rootInverse, node.matrixWorld);
    parts.push(
      node.geometry.uuid,
      kinds.join(','),
      `${node.geometry.drawRange.start}:${node.geometry.drawRange.count}`,
      localToRoot.elements.map(v => v.toPrecision(12)).join(','),
    );
  });
  if (!first) {
    const data = buildGlassNeckTraceData(root, select);
    return { data, release: () => data.dispose() };
  }
  const key = parts.join('|');
  let map = traceCache.get(first);
  if (!map) {
    map = new Map();
    traceCache.set(first, map);
  }
  let entry = map.get(key);
  if (!entry) {
    let cpuMap = cpuTraceCache.get(first);
    if (!cpuMap) {
      cpuMap = new Map();
      cpuTraceCache.set(first, cpuMap);
    }
    const cachedTemplate = cpuMap.get(key);
    const built = cachedTemplate ? rewrapGlassNeckTrace(cachedTemplate) : buildGlassNeckTraceData(root, select);
    if (!cachedTemplate) cpuMap.set(key, built);
    entry = { data: built, owners: 0 };
    map.set(key, entry);
  }
  entry.owners++;
  let released = false;
  return {
    data: entry.data,
    release() {
      if (released) return;
      released = true;
      if (--entry!.owners === 0) {
        entry!.data.dispose();
        map!.delete(key);
      }
    },
  };
}

/** A separate whole-shell draw is necessary: native MeshPhysical transmission
 * does not follow the inner wall, cap or label through a hollow glass cavity. */
export function createGlassNeckMaterialContext(root: THREE.Object3D,
  select: (mesh: THREE.Mesh, material: THREE.Material) => 1 | 3 | 4 | 5 | undefined) {
  const lease = acquireGlassNeckTrace(root, select);
  const data = lease.data;
  const rootInverse = root.matrixWorld.clone().invert();
  let cap: THREE.MeshStandardMaterial | undefined, label: THREE.MeshStandardMaterial | undefined, liquidColor: THREE.Color | undefined;
  let liquidMaterial: THREE.MeshStandardMaterial | undefined;
  let defaults: LiveLiquidOptics = { clarity: .7, density: .3, turbidity: .2, brightness: 1, scattering: .2, roughness: .14, ior: 1.333 };
  const opaque = {
    glassNeckCapColor: { value: new THREE.Color('#c0c0c0') },
    glassNeckCapRoughness: { value: .55 }, glassNeckCapMetalness: { value: 1 },
    glassNeckLabelColor: { value: new THREE.Color('white') }, glassNeckLabelMap: { value: null as THREE.Texture | null },
    glassNeckHasLabelMap: { value: 0 }, glassNeckLabelUvMatrix: { value: new THREE.Matrix3() },
    // Rear-facing paper is opaque and unprinted.
    glassNeckLabelBackColor: { value: new THREE.Color('#c8cbd2') },
    glassNeckLiquidColor: { value: new THREE.Color('#be2838') },
    glassNeckLiquidClarity: { value: defaults.clarity }, glassNeckLiquidDensity: { value: defaults.density },
    glassNeckLiquidTurbidity: { value: defaults.turbidity }, glassNeckLiquidBrightness: { value: defaults.brightness },
    glassNeckLiquidScattering: { value: defaults.scattering }, glassNeckLiquidRoughness: { value: defaults.roughness },
    glassNeckLiquidIor: { value: defaults.ior },
    glassNeckLiquidSurfaceCapture: { value: 0 },
  };
  const updateLiquid = (value: LiveLiquidOptics | undefined, color?: string) => {
    const next = value ? normalizeLiquidOptics(value) : defaults;
    for (const key of ['clarity', 'density', 'turbidity', 'brightness', 'scattering', 'roughness', 'ior'] as const) {
      const name = `glassNeckLiquid${key[0].toUpperCase()}${key.slice(1)}` as keyof typeof opaque;
      (opaque[name] as THREE.IUniform<number>).value = next[key];
    }
    if (color) opaque.glassNeckLiquidColor.value.set(color);
  };
  return {
    dispose: () => lease.release(),
    registerOpaque(material: THREE.MeshStandardMaterial, kind: 3 | 4) { if (kind === 3) cap = material; else label = material; },
    registerLiquid(color: THREE.Color, value?: LiveLiquidOptics, material?: THREE.MeshStandardMaterial, surfaceCapture = 0) {
      liquidColor = color; liquidMaterial = material;
      opaque.glassNeckLiquidSurfaceCapture.value = THREE.MathUtils.clamp(Number.isFinite(surfaceCapture) ? surfaceCapture : 0, 0, 1);
      if (value) defaults = normalizeLiquidOptics(value);
      updateLiquid(undefined);
    },
    updateLiquid,
    configure(material: THREE.MeshPhysicalMaterial, mesh: THREE.Mesh) {
      const meshToTrace = new THREE.Matrix4().multiplyMatrices(rootInverse, mesh.matrixWorld);
      const traceToMesh = meshToTrace.clone().invert();
      const uniforms = {
        ...createBottleBackdropUniforms(), ...opaque,
        glassNeckTriangles: { value: data.triangles }, glassNeckNodes: { value: data.nodes }, glassNeckUvs: { value: data.uvs },
        glassNeckDataWidth: { value: data.width }, glassNeckMaxBounces: { value: 6 }, glassNeckEpsilon: { value: data.epsilon },
        glassNeckRoughness: { value: .042 },
        glassNeckMeshToTrace: { value: meshToTrace },
        glassNeckNormalToTrace: { value: new THREE.Matrix3().getNormalMatrix(meshToTrace) },
        glassNeckToScene: { value: new THREE.Matrix4() }, glassNeckSceneToClip: { value: new THREE.Matrix4() },
        glassNeckBackgroundDistance: { value: .25 }, glassNeckCamera: { value: new THREE.Vector3() },
        glassNeckView: { value: new THREE.Vector3() }, glassNeckOrthographic: { value: 0 },
      };
      // Opt into Three's transmission pass solely to bind its opaque reservoir
      // sampler; glassNeckShade still owns the complete hollow-shell path.
      material.transmission = 1; material.transparent = true; material.opacity = 1;
      // The nearest entry owns the entire hollow path. Keep its depth so the
      // far inner FrontSide cannot blend a second copy over the same pixel.
      material.side = THREE.FrontSide; material.depthWrite = true;
      material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
          varying vec4 vBottleBackdropClip;
          uniform mat4 glassNeckMeshToTrace;
          uniform mat3 glassNeckNormalToTrace;
          varying vec3 vGlassNeckPosition;
          varying vec3 vGlassNeckNormal;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
          vGlassNeckPosition=(glassNeckMeshToTrace*vec4(transformed,1.0)).xyz;
          vGlassNeckNormal=normalize(glassNeckNormalToTrace*objectNormal);`)
          .replace('#include <project_vertex>', '#include <project_vertex>\n          vBottleBackdropClip=gl_Position;');
        const main = shader.fragmentShader.indexOf('void main() {');
        if (main < 0) throw new Error('Neck optics requires the Three physical shader');
        // Expand cube_uv_reflection_fragment with textureLod(..., 0.0) so WebGL2 -> D3D11 FXC
        // never sees implicit gradient Sample() inside glassNeckShade's ray-bounce loop (eliminates 13.5s FXC unroll hang!).
        const d3dSafeCubeUv = THREE.ShaderChunk.cube_uv_reflection_fragment.replace(
          'return texture2D( envMap, uv ).rgb;',
          'return textureLod( envMap, uv, 0.0 ).rgb;',
        );
        const prefix = shader.fragmentShader
          .slice(0, main)
          .replace('#include <cube_uv_reflection_fragment>', d3dSafeCubeUv);
        shader.fragmentShader = prefix + BOTTLE_BACKDROP_GLSL + GLASS_NECK_OPTICS_GLSL + `
          void main() {
            #include <clipping_planes_fragment>
            #include <logdepthbuf_fragment>
            vec4 result=glassNeckShade();
            gl_FragColor=vec4(result.rgb/max(result.a,.000001),result.a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            #include <premultiplied_alpha_fragment>
          }`;
      };
      const sceneToTrace = new THREE.Matrix4();
      material.onBeforeRender = (_renderer, scene, camera, _geometry, object) => {
        updateBottleBackdropUniforms(uniforms, scene);
        uniforms.glassNeckToScene.value.multiplyMatrices(object.matrixWorld, traceToMesh);
        sceneToTrace.copy(uniforms.glassNeckToScene.value).invert();
        camera.getWorldPosition(uniforms.glassNeckCamera.value).applyMatrix4(sceneToTrace);
        camera.getWorldDirection(uniforms.glassNeckView.value).transformDirection(sceneToTrace);
        uniforms.glassNeckOrthographic.value = camera instanceof THREE.OrthographicCamera ? 1 : 0;
        uniforms.glassNeckSceneToClip.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        uniforms.glassNeckBackgroundDistance.value = .25 * uniforms.glassNeckToScene.value.getMaxScaleOnAxis();
        // Glass290WebRenderer uses .85 smoothness for Neck vs .958 body.
        // Retain that relative finish while honoring the shared body slider.
        uniforms.glassNeckRoughness.value = THREE.MathUtils.clamp(.15 + material.roughness - .042, 0, 1);
        const budget = (scene.userData as { opticalMaxBounces?: number } | undefined)?.opticalMaxBounces;
        if (typeof budget === 'number' && budget > 0) uniforms.glassNeckMaxBounces.value = budget;
        if (cap) {
          opaque.glassNeckCapColor.value.copy(cap.color); opaque.glassNeckCapRoughness.value = cap.roughness;
          opaque.glassNeckCapMetalness.value = cap.metalness;
        }
        if (label) {
          opaque.glassNeckLabelColor.value.copy(label.color); opaque.glassNeckLabelMap.value = label.map;
          opaque.glassNeckHasLabelMap.value = label.map ? 1 : 0;
          if (label.map) opaque.glassNeckLabelUvMatrix.value.copy(label.map.matrix);
        }
        if (liquidColor) opaque.glassNeckLiquidColor.value.copy(liquidColor);
        // Keep the traced far-side hit as unprinted opaque paper.
        opaque.glassNeckLabelBackColor.value.set('#c8cbd2');
        if (liquidMaterial) {
          const live = liquidOpticsValues.get(liquidMaterial);
          updateLiquid(live?.value, live?.color);
        }
      };
      material.customProgramCacheKey = () => 'pullcap-hollow-glass-neck-v1';
    },
  };
}
