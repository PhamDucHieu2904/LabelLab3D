const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const filename = path.resolve(__dirname, '../../lib/mockup/camera-presets.ts');
const loaded = new Module(filename, module);
loaded.filename = filename;
loaded.paths = module.paths;
loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, filename);
const { STUDIO_CAMERA_PRESETS: presets, STUDIO_CAMERA_TARGET_OFFSET: offset,
  STUDIO_CAMERA_SMOOTH_TIME: smoothTime, STUDIO_CAMERA_METRES_PER_UNIT: metresPerUnit,
  studioCameraDestination: destination, smoothDamp: damp, smoothDampAngle: dampAngle } = loaded.exports;
const near = (actual, expected, tolerance = 1e-10) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

test('all four studio camera views retain exact positions, rotations, FOV and order', () => {
  assert.deepEqual(presets, [
    { id: 'view-1', label: 'View 1', position: [0, 1, -5], rotation: [0, 0, 0], fieldOfView: 27 },
    { id: 'view-2', label: 'View 2', position: [0, 1, -19.999998], rotation: [0, 0, 0], fieldOfView: 10 },
    { id: 'view-3', label: 'View 3', position: [.03945524, -.50026906, -3.3437643], rotation: [-25, 0, 0], fieldOfView: 39.18977 },
    { id: 'view-4', label: 'View 4', position: [1.2723889, 2.6819835, -3.1030798], rotation: [26.63438, 337.70438, 0], fieldOfView: 37.982372 },
  ]);
  assert.deepEqual(offset, [0, 1, 0]);
  assert.equal(smoothTime, .15);
  const radii = [5, 19.999998, 3.66512259853763, 3.75195232542786];
  presets.forEach((preset, i) => near(Math.hypot(...preset.position.map((v, j) => v - offset[j])), radii[i]));
});

test('absolute web destinations reflect camera Z with exact exported scale, elevation and FOV', () => {
  assert.equal(metresPerUnit, .1);
  const expected = [
    { yawDegrees: 0, pitchDegrees: 0, distanceMetres: .5, fieldOfView: 27 },
    { yawDegrees: 0, pitchDegrees: 0, distanceMetres: 1.9999998, fieldOfView: 10 },
    { yawDegrees: 0, pitchDegrees: -25, distanceMetres: .366512259853763, fieldOfView: 39.18977 },
    { yawDegrees: 22.29562, pitchDegrees: 26.63438, distanceMetres: .375195232542786, fieldOfView: 37.982372 },
  ];
  const snapshots = presets.map((preset, index) => {
    const result = destination(preset.id);
    for (const key of Object.keys(expected[index])) near(result[key], expected[index][key]);
    return result;
  });
  // Selecting other views and mutating returned values cannot affect a destination.
  for (const preset of [...presets].reverse()) destination(preset.id).distanceMetres = 999;
  presets.forEach((preset, index) => assert.deepEqual(destination(preset.id), snapshots[index]));
  const low = destination('view-3');
  assert.ok(Math.sin(low.pitchDegrees * Math.PI / 180) * low.distanceMetres < 0);
  const angled = destination('view-4');
  assert.ok(Math.sin(angled.yawDegrees * Math.PI / 180) * angled.distanceMetres > 0);
  assert.throws(() => destination('front'));
});

test('critically-damped smoothing matches a known .15-second response', () => {
  const result = damp(0, 1, 0, .15, .15);
  near(result.value, 1 - 3 / 6.8);
  near(result.velocity, (80 / 3) / 6.8);
  assert.deepEqual(damp(2, 8, 3, .15, 0), { value: 2, velocity: 3 });
});

function simulate(step, current = 0, target = 1, velocity = 0, duration = .75) {
  for (let t = 0; t < duration - 1e-9; t += step) {
    const result = damp(current, target, velocity, smoothTime, Math.min(step, duration - t));
    assert.ok(result.value <= target);
    assert.ok(result.value >= current);
    ({ value: current, velocity } = result);
  }
  return current;
}

test('damping converges monotonically without overshoot and stays consistent across frame rates', () => {
  const values = [30, 60, 120].map(fps => simulate(1 / fps));
  values.forEach(value => near(value, 1, .001));
  assert.ok(Math.max(...values) - Math.min(...values) < .00005);
  assert.deepEqual(damp(0, 1, 1000, .15, .1), { value: 1, velocity: 0 });
  assert.deepEqual(damp(1, 0, -1000, .15, .1), { value: 0, velocity: 0 });
});

test('angle damping crosses 360 and negative boundaries by the shortest arc', () => {
  const forward = dampAngle(350, 10, 0, .15, 1 / 60);
  assert.ok(forward.value > 350 && forward.value < 370);
  const backward = dampAngle(10, 350, 0, .15, 1 / 60);
  assert.ok(backward.value < 10 && backward.value > -10);
  near(dampAngle(-350, -10, 0, .15, 1 / 60).value, backward.value - 360);
  let value = 350, velocity = 0;
  for (let i = 0; i < 120; i++) ({ value, velocity } = dampAngle(value, 10, velocity, .15, 1 / 60));
  near(value, 370, .00001);
});

const THREE = require('three');
const cameraFile = path.resolve(__dirname, '../../lib/mockup/camera.ts');
const cameraModule = new Module(cameraFile, module);
cameraModule.filename = cameraFile; cameraModule.paths = module.paths;
const nativeCameraRequire = cameraModule.require.bind(cameraModule);
cameraModule.require = name => name === './camera-presets' ? loaded.exports : nativeCameraRequire(name);
cameraModule._compile(ts.transpileModule(fs.readFileSync(cameraFile, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, cameraFile);

test('authored camera framing centers all cans and bottles cleanly without bottom droop or clipping', () => {
  assert.equal(typeof cameraModule.exports.authoredMockupCameraFrame, 'function');
  const samples = [
    ['can-250-short', 0.091, 0.066, undefined],
    ['can-180', 0.1098, 0.0534, undefined],
    ['can-330', 0.1149, 0.0658, undefined],
    ['pet-500-aloe', 0.2088, 0.0586, undefined],
    ['pet-320-full', 0.149808, 0.064294, 'bounds'],
    ['pet-1000', 0.264833, 0.076898, 'bounds'],
  ];
  for (const [label, height, width, cameraFraming] of samples) {
    const bounds = new THREE.Box3(
      new THREE.Vector3(-width / 2, -height / 2, -width / 2),
      new THREE.Vector3(width / 2, height / 2, width / 2),
    );
    const center = bounds.getCenter(new THREE.Vector3());
    for (const aspect of [1, 4 / 5, 9 / 16, 16 / 9]) {
      for (const preset of presets) {
        const asset = cameraFraming ? { src: `/${label}.glb`, cameraFraming } : { src: `/${label}.glb` };
        const frame = cameraModule.exports.authoredMockupCameraFrame(bounds, asset, preset.id, aspect);
        assert.ok(frame.target.distanceTo(center) < 1e-12, `${label} ${preset.id} target must equal bounds center`);
        const direction = cameraModule.exports.mockupCameraDirection(preset.id);
        const camera = new THREE.PerspectiveCamera(frame.fieldOfView, aspect, 0.0001, 100);
        camera.position.copy(frame.target).addScaledVector(direction, frame.distanceMetres);
        camera.lookAt(frame.target);
        camera.updateMatrixWorld();
        let minNdcY = Infinity;
        let maxNdcY = -Infinity;
        for (const x of [bounds.min.x, bounds.max.x]) {
          for (const y of [bounds.min.y, bounds.max.y]) {
            for (const z of [bounds.min.z, bounds.max.z]) {
              const p = new THREE.Vector3(x, y, z).project(camera);
              assert.ok(Math.abs(p.x) <= 0.785 && Math.abs(p.y) <= 0.785, `${label} ${preset.id}: product clipped (${p.x},${p.y})`);
              if (p.y < minNdcY) minNdcY = p.y;
              if (p.y > maxNdcY) maxNdcY = p.y;
            }
          }
        }
        // In level front views (view-1 / view-2), product stays dead-center vertically (top margin == bottom margin)
        if (preset.id === 'view-1' || preset.id === 'view-2') {
          near(minNdcY + maxNdcY, 0, 1e-4);
        }
      }
    }
    const focus = cameraModule.exports.authoredMockupCameraFocus(bounds, `/${label}.glb`);
    assert.ok(focus.distanceTo(center) < 1e-12, `${label} authoredMockupCameraFocus centers on bounds`);
  }
});

test('dolly-zoom FOV sweep stays drift-free across hundreds of frames and preserves authored/user zoom ratios', () => {
  const bounds = new THREE.Box3(
    new THREE.Vector3(-0.033, -0.057, -0.033),
    new THREE.Vector3(0.033, 0.057, 0.033),
  );
  const radius = bounds.getBoundingSphere(new THREE.Sphere()).radius;
  const direction = cameraModule.exports.mockupCameraDirection('view-4');
  const aspect = 16 / 9;

  // Start from an authored small-can distance (wider than raw fitMockupCamera) — must not jump on first step.
  const authored = cameraModule.exports.authoredMockupCameraFrame(bounds, { src: '/can-330.glb' }, 'view-4', aspect);
  let fov = authored.fieldOfView;
  let distance = authored.distanceMetres;
  const initialDistance = distance;
  const initialFov = fov;

  // Sweep smoothly down to 12 deg, up to 80 deg, and back to the exact initial FOV in ~0.4 deg frames.
  const targets = [12, 80, initialFov];
  for (const target of targets) {
    const step = target > fov ? 0.4 : -0.4;
    while (Math.abs(target - fov) > 1e-9) {
      const nextFov = Math.abs(target - fov) <= Math.abs(step) ? target : fov + step;
      const result = cameraModule.exports.dollyZoomDistanceForFov(
        bounds, direction, aspect, fov, nextFov, distance, radius, 0.78,
      );
      // Distance must move monotonically opposite to FOV (narrower FOV => farther camera).
      if (nextFov < fov) assert.ok(result.distance > distance);
      else assert.ok(result.distance < distance);
      assert.ok(result.distance >= result.minDistance - 1e-12);
      assert.ok(result.distance <= result.maxDistance + 1e-12);
      fov = nextFov;
      distance = result.distance;
    }
  }
  near(distance, initialDistance, 1e-9);

  // User zoomed in closely (0.35x fit distance) should stay zoomed in without snapping back to 0.45x.
  const baseFit = cameraModule.exports.fitMockupCamera(bounds, direction, aspect, 30, 0.78);
  const zoomedIn = baseFit * 0.35;
  const zoomedStep = cameraModule.exports.dollyZoomDistanceForFov(bounds, direction, aspect, 30, 28, zoomedIn, radius, 0.78);
  const nextFit = cameraModule.exports.fitMockupCamera(bounds, direction, aspect, 28, 0.78);
  near(zoomedStep.distance, nextFit * 0.35, 1e-9);
});
