import type { GarmentBlueprint } from '../core/types';
import type { CompiledGarmentMesh } from '../meshing/seam-sampler';
import {
  solveGarmentClothXPBD,
  type ClothSolveOptions,
  type ClothSolveResult,
  type SeamWeldCluster,
} from './xpbd-solver';
import type { SolverWorkerRequest, SolverWorkerResponse } from './solver.worker';

export interface GarmentSolverClient {
  solve(
    compiled: CompiledGarmentMesh,
    options?: ClothSolveOptions,
  ): Promise<ClothSolveResult>;
  dispose(): void;
}

/**
 * Non-blocking Web Worker client for XPBD cloth solving in the browser, with automatic
 * latest-request superseding (stale slider solves cancel cleanly) and transparent synchronous
 * fallback for Node.js headless tests or restricted environments!
 */
export function createGarmentSolverClient(): GarmentSolverClient {
  let worker: Worker | null = null;
  let workerBroken = false;
  let nextReqId = 1;
  let pending: {
    requestId: number;
    resolve: (res: ClothSolveResult) => void;
    reject: (err: Error) => void;
  } | null = null;

  const ensureWorker = (): Worker | null => {
    if (workerBroken || typeof window === 'undefined' || typeof Worker === 'undefined') {
      return null;
    }
    if (!worker) {
      try {
        worker = new Worker(new URL('./solver.worker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = (ev: MessageEvent<SolverWorkerResponse>) => {
          const msg = ev.data;
          if (!pending || pending.requestId !== msg.requestId) return;
          const active = pending;
          pending = null;
          if (!msg.ok || !msg.settledPositions || !msg.sewKeyframes || !msg.telemetry) {
            active.reject(new Error(msg.error || 'Worker cloth solve failed'));
            return;
          }

          // Unpack seam clusters
          const clusters: SeamWeldCluster[] = [];
          if (msg.seamClusterFlat && msg.seamClusterOffsets) {
            const offsets = msg.seamClusterOffsets;
            for (let i = 0; i < offsets.length - 1; i++) {
              clusters.push({
                members: msg.seamClusterFlat.slice(offsets[i], offsets[i + 1]),
              });
            }
          }

          active.resolve({
            settledPositions: msg.settledPositions,
            sewKeyframes: msg.sewKeyframes,
            seamClusters: clusters,
            telemetry: msg.telemetry,
          });
        };
        worker.onerror = () => {
          workerBroken = true;
          worker?.terminate();
          worker = null;
        };
      } catch {
        workerBroken = true;
        worker = null;
      }
    }
    return worker;
  };

  return {
    solve(compiled: CompiledGarmentMesh, options?: ClothSolveOptions): Promise<ClothSolveResult> {
      const w = ensureWorker();
      if (!w) {
        return Promise.resolve(solveGarmentClothXPBD(compiled, options));
      }

      const requestId = nextReqId++;
      // Supersede any stale in-flight request quietly
      if (pending) {
        pending.reject(new Error('SUPERSEDED'));
        pending = null;
      }

      return new Promise<ClothSolveResult>((resolve, reject) => {
        pending = { requestId, resolve, reject };
        const warmCopy = options?.warmStartPositions
          ? new Float32Array(options.warmStartPositions)
          : null;
        const payload: SolverWorkerRequest = {
          requestId,
          blueprint: compiled.blueprint as GarmentBlueprint,
          warmStartPositions: warmCopy,
          keyframeCount: options?.keyframeCount,
        };
        const transfer: Transferable[] = warmCopy ? [warmCopy.buffer] : [];
        try {
          w.postMessage(payload, transfer);
        } catch {
          // Graceful sync fallback if Worker serialization fails
          pending = null;
          workerBroken = true;
          resolve(solveGarmentClothXPBD(compiled, options));
        }
      });
    },
    dispose() {
      if (pending) {
        pending.reject(new Error('DISPOSED'));
        pending = null;
      }
      worker?.terminate();
      worker = null;
    },
  };
}
