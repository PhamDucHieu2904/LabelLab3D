import type { GarmentBlueprint } from '../core/types';
import { compileGarmentMesh } from '../meshing/seam-sampler';
import { solveGarmentClothXPBD, type ClothSolveOptions } from './xpbd-solver';

export interface SolverWorkerRequest {
  readonly requestId: number;
  readonly blueprint: GarmentBlueprint;
  readonly warmStartPositions?: Float32Array | null;
  readonly keyframeCount?: number;
}

export interface SolverWorkerResponse {
  readonly requestId: number;
  readonly ok: boolean;
  readonly error?: string;
  readonly vertCount?: number;
  readonly triCount?: number;
  readonly settledPositions?: Float32Array;
  readonly sewKeyframes?: Float32Array[];
  readonly seamClusterFlat?: Uint32Array;
  readonly seamClusterOffsets?: Uint32Array;
  readonly telemetry?: {
    readonly solveMs: number;
    readonly substeps: number;
    readonly edgeConstraintCount: number;
    readonly bendConstraintCount: number;
    readonly seamPairCount: number;
    readonly maxSeamGapMm: number;
    readonly warmStarted: boolean;
  };
}

/**
 * Dedicated Web Worker executing 2D Seam-Synced Meshing + XPBD Cloth Draping off the UI thread.
 * Transfers typed ArrayBuffers with zero-copy `postMessage(..., transferables)` so the main
 * Three.js render loop stays locked at 60 FPS even while solving or dragging sliders!
 */
const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<SolverWorkerRequest>) => void) | null;
  postMessage: (msg: SolverWorkerResponse, transfer?: Transferable[]) => void;
};

ctx.onmessage = (ev: MessageEvent<SolverWorkerRequest>) => {
  const { requestId, blueprint, warmStartPositions, keyframeCount } = ev.data;
  try {
    const compiled = compileGarmentMesh(blueprint);
    const solveOpts: ClothSolveOptions = {
      warmStartPositions: warmStartPositions ?? null,
      keyframeCount,
    };
    const result = solveGarmentClothXPBD(compiled, solveOpts);

    // Pack seam clusters into flat transferable buffers
    let totalMembers = 0;
    for (const c of result.seamClusters) totalMembers += c.members.length;
    const seamClusterFlat = new Uint32Array(totalMembers);
    const seamClusterOffsets = new Uint32Array(result.seamClusters.length + 1);
    let cursor = 0;
    for (let i = 0; i < result.seamClusters.length; i++) {
      seamClusterOffsets[i] = cursor;
      seamClusterFlat.set(result.seamClusters[i].members, cursor);
      cursor += result.seamClusters[i].members.length;
    }
    seamClusterOffsets[result.seamClusters.length] = cursor;

    const settledCopy = new Float32Array(result.settledPositions);
    const keyframesCopy = result.sewKeyframes.map((kf) => new Float32Array(kf));

    const transferables: Transferable[] = [
      settledCopy.buffer,
      seamClusterFlat.buffer,
      seamClusterOffsets.buffer,
      ...keyframesCopy.map((kf) => kf.buffer),
    ];

    ctx.postMessage(
      {
        requestId,
        ok: true,
        vertCount: compiled.vertCount,
        triCount: compiled.triCount,
        settledPositions: settledCopy,
        sewKeyframes: keyframesCopy,
        seamClusterFlat,
        seamClusterOffsets,
        telemetry: result.telemetry,
      },
      transferables,
    );
  } catch (err) {
    ctx.postMessage({
      requestId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
