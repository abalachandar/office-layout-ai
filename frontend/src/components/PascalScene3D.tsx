/**
 * PascalScene3D — renders a generated layout through Pascal's 3D runtime
 * (@pascal-app/viewer) instead of our hand-rolled Scene3D.
 *
 * The layout is converted to a Pascal scene graph (see utils/pascalConverter)
 * and pushed into Pascal's Zustand scene store, which the Viewer reads from.
 * The Viewer owns its own canvas, camera, lighting and post-processing.
 *
 * View-only for now: the store is set read-only, and furniture is not yet
 * converted because Pascal's ItemNode requires a GLB asset per furniture type.
 */

import { useEffect, useMemo, useState } from 'react';
import { loadPlugin, useScene } from '@pascal-app/core';
import { builtinPlugin } from '@pascal-app/nodes';
import { Viewer } from '@pascal-app/viewer';

import { layoutToPascalScene, summarizeScene } from '../utils/pascalConverter';
import type { GeneratedLayout } from '../types';

interface Props {
  layout: GeneratedLayout;
}

/**
 * The built-in node registry is global and must be loaded exactly once before
 * any Viewer mounts, so the promise is memoised at module scope rather than
 * per component.
 */
let pluginLoad: Promise<unknown> | null = null;
function ensurePluginLoaded(): Promise<unknown> {
  if (!pluginLoad) pluginLoad = Promise.resolve(loadPlugin(builtinPlugin));
  return pluginLoad;
}

/** Pascal renders through WebGPU; fail with an explanation rather than a blank canvas. */
function webGpuSupported(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

export default function PascalScene3D({ layout }: Props) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState<string>('');

  const scene = useMemo(() => layoutToPascalScene(layout), [layout]);
  const summary = useMemo(() => summarizeScene(scene), [scene]);

  useEffect(() => {
    if (!webGpuSupported()) {
      setStatus('error');
      setMessage(
        'This browser does not expose WebGPU, which Pascal’s renderer requires. ' +
          'Try current Chrome or Edge, or use the built-in 3D view.',
      );
      return;
    }

    let cancelled = false;

    ensurePluginLoaded()
      .then(() => {
        if (cancelled) return;
        const store = useScene.getState();
        store.setScene(scene.nodes as never, scene.rootNodeIds as never);
        store.setReadOnly(true);
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setStatus('error');
        setMessage(err instanceof Error ? err.message : String(err));
      });

    return () => {
      cancelled = true;
    };
  }, [scene]);

  // Drop the scene on unmount so switching layouts cannot leave stale
  // geometry in the shared store.
  useEffect(() => {
    return () => {
      try {
        useScene.getState().unloadScene();
      } catch {
        /* store may already be torn down */
      }
    };
  }, []);

  if (status === 'error') {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-50">
        <div className="max-w-md text-center px-6">
          <p className="text-sm font-medium text-slate-700">Pascal viewer unavailable</p>
          <p className="mt-2 text-sm text-slate-500">{message}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      {status === 'loading' && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-50">
          <p className="text-sm text-slate-500">Loading Pascal scene…</p>
        </div>
      )}

      <Viewer />

      <div className="absolute bottom-3 left-3 z-10 rounded-md bg-white/85 backdrop-blur px-3 py-2 text-xs text-slate-600 shadow-sm">
        <span className="font-medium text-slate-800">Pascal viewer</span>
        <span className="mx-2 text-slate-300">|</span>
        {summary.total} nodes
        <span className="mx-2 text-slate-300">|</span>
        {summary.byType.wall ?? 0} walls, {summary.byType.zone ?? 0} zones
        <span className="mx-2 text-slate-300">|</span>
        <span className="text-slate-400">furniture not yet converted</span>
      </div>
    </div>
  );
}
