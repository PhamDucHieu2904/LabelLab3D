import * as THREE from 'three';
import type { MockupCameraPreset } from './contracts';
import { studioCameraDestination } from './camera-presets';

export const MOCKUP_ASPECTS = { square: 1, portrait: 4 / 5, landscape: 16 / 9, story: 9 / 16 } as const;

/** Reserve the homepage tilt throughout local yaw, without resizing every frame. */
export function mockupShowcaseBounds(bounds: THREE.Box3, pose: THREE.Quaternion): THREE.Box3 {
  const center = bounds.getCenter(new THREE.Vector3());
  const envelope = mockupOrbitBounds(bounds).translate(center.clone().negate());
  const rotated = envelope.clone().applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(pose));
  return rotated.union(envelope).translate(center);
}

export function normalizeMockupAspect(aspect: number): number {
  return Number.isFinite(aspect) ? Math.min(3, Math.max(0.4, aspect)) : 1;
}

export function mockupCameraDirection(preset: MockupCameraPreset): THREE.Vector3 {
  const authored = preset.startsWith('view-') ? studioCameraDestination(preset as Parameters<typeof studioCameraDestination>[0]) : undefined;
  const yaw = authored ? THREE.MathUtils.degToRad(authored.yawDegrees) : preset === 'three-quarter' ? Math.PI / 4 : 0;
  const elevation = authored ? THREE.MathUtils.degToRad(authored.pitchDegrees) : preset === 'three-quarter' ? 0.12 : 0.025;
  return new THREE.Vector3(Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), Math.cos(yaw) * Math.cos(elevation));
}

/** Center camera focus on the product's measured bounding-box center so short cans,
 * tall bottles, cups, and pouches all sit cleanly in the middle of the viewport. */
export function authoredMockupCameraFocus(bounds: THREE.Box3, _modelSrc?: string): THREE.Vector3 {
  void _modelSrc;
  return bounds.getCenter(new THREE.Vector3());
}

/** Perspective fit in the actual view basis, valid at every azimuth/elevation. */
export function fitMockupCamera(bounds: THREE.Box3, direction: THREE.Vector3, aspect: number, fov: number, fill = 0.8): number {
  const view = direction.clone().normalize();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), view).normalize();
  if (right.lengthSq() < 0.5) right.set(1, 0, 0);
  const up = new THREE.Vector3().crossVectors(view, right).normalize();
  const center = bounds.getCenter(new THREE.Vector3());
  const tanY = Math.tan(THREE.MathUtils.degToRad(fov) / 2) * Math.min(0.95, Math.max(0.4, fill));
  const tanX = tanY * normalizeMockupAspect(aspect);
  let distance = 0;
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    const relative = new THREE.Vector3(x, y, z).sub(center);
    const depth = relative.dot(view);
    distance = Math.max(distance, depth + Math.abs(relative.dot(right)) / tanX, depth + Math.abs(relative.dot(up)) / tanY);
  }
  return Math.max(distance, bounds.getSize(new THREE.Vector3()).length() * 0.55, 0.001);
}

/** Frame every product centered on its measured bounds inside authored view presets,
 * preserving relative physical scale while pulling back automatically for tall/wide items. */
export function authoredMockupCameraFrame(
  bounds: THREE.Box3,
  _asset: { src: string; cameraFraming?: 'bounds' },
  preset: Parameters<typeof studioCameraDestination>[0],
  aspect: number,
) {
  void _asset;
  const authored = studioCameraDestination(preset);
  const direction = mockupCameraDirection(preset);
  return {
    distanceMetres: Math.max(authored.distanceMetres, fitMockupCamera(bounds, direction, aspect, authored.fieldOfView, 0.78)),
    fieldOfView: authored.fieldOfView,
    target: bounds.getCenter(new THREE.Vector3()),
  };
}

/** Conservative radial envelope keeps a freely rotated product inside its fit. */
export function mockupOrbitBounds(bounds: THREE.Box3): THREE.Box3 {
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const radius = Math.hypot(size.x, size.z) / 2;
  return new THREE.Box3(new THREE.Vector3(center.x - radius, bounds.min.y, center.z - radius),
    new THREE.Vector3(center.x + radius, bounds.max.y, center.z + radius));
}

export function orbitMockupCamera(position: THREE.Vector3, target: THREE.Vector3, radians: number): void {
  const relative = position.clone().sub(target);
  relative.applyAxisAngle(new THREE.Vector3(0, 1, 0), radians);
  position.copy(target).add(relative);
}

/**
 * Computes the perspective-compensated camera distance for a live FOV step so
 * the subject keeps its exact apparent framing and user zoom ratio without
 * jumping from authored presets or accumulating drift across continuous frames.
 */
export function dollyZoomDistanceForFov(
  bounds: THREE.Box3,
  direction: THREE.Vector3,
  aspect: number,
  currentFov: number,
  nextFov: number,
  currentDistance: number,
  subjectRadius: number,
  fill = 0.78,
): { fitDistance: number; distance: number; minDistance: number; maxDistance: number } {
  const safeCurrentDistance = Math.max(currentDistance, 0.0001);
  const oldFit = fitMockupCamera(bounds, direction, aspect, currentFov, fill);
  const nextFit = fitMockupCamera(bounds, direction, aspect, nextFov, fill);
  const ratio = safeCurrentDistance / Math.max(oldFit, 0.0001);
  const minDistance = Math.max(subjectRadius * 0.65, nextFit * 0.25);
  const maxDistance = nextFit * 6;
  const distance = THREE.MathUtils.clamp(nextFit * ratio, minDistance, maxDistance);
  return { fitDistance: nextFit, distance, minDistance, maxDistance };
}
