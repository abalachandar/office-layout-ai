/**
 * PascalScene3D — renders a generated layout through Pascal's 3D runtime
 * (@pascal-app/viewer) instead of our hand-rolled Scene3D.
 *
 * The layout is converted to a Pascal scene graph (see utils/pascalConverter)
 * and pushed into Pascal's Zustand scene store, which the Viewer reads from.
 * The Viewer owns its own canvas, camera, lighting and post-processing.
 *
 * View-only for now: the store is set read-only. Furniture renders as real GLB
 * models from Pascal's catalog, streamed from their CDN, so this view needs
 * network access.
 */

import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { loadPlugin, useScene } from '@pascal-app/core';
import { builtinPlugin } from '@pascal-app/nodes';
import { Viewer } from '@pascal-app/viewer';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import { Maximize2 } from 'lucide-react';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';

import { layoutToPascalScene, summarizeScene } from '../utils/pascalConverter';
import type { GeneratedLayout } from '../types';

interface Props {
  layout: GeneratedLayout;
  /**
   * Rendered if Pascal cannot start (no WebGPU, or the viewer throws). Lets
   * the single 3D tab degrade to the built-in renderer rather than showing an
   * error where the model should be.
   */
  fallback?: ReactNode;
}

/**
 * Pascal's renderer runs a lot of WebGPU setup during render. Without a
 * boundary, any failure in there propagates up and unmounts the entire app —
 * the user sees a white page and has to reload. Contain it here so a broken
 * viewer costs the tab, not the session, and show the error rather than
 * swallowing it.
 */
class ViewerErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[PascalScene3D] viewer crashed:', error);
  }

  render() {
    if (this.state.error) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div className="w-full h-full flex items-center justify-center bg-slate-50">
          <div className="max-w-lg px-6 text-center">
            <p className="text-sm font-medium text-slate-700">
              Pascal viewer failed to render
            </p>
            <p className="mt-2 text-sm text-slate-500">
              The rest of the app is unaffected — use the 3D View tab.
            </p>
            <pre className="mt-4 text-left text-xs bg-slate-100 text-slate-700 rounded-lg p-3 overflow-auto max-h-48 whitespace-pre-wrap">
              {this.state.error.message}
            </pre>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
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

/** Id of Pascal's built-in node plugin, as the scene store records it. */
const BUILTIN_PLUGIN_ID =
  (builtinPlugin as unknown as { id?: string }).id ?? 'pascal:core';

/** Pascal renders through WebGPU; fail with an explanation rather than a blank canvas. */
function webGpuSupported(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

export default function PascalScene3D({ layout, fallback }: Props) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState<string>('');

  const scene = useMemo(() => layoutToPascalScene(layout), [layout]);
  const summary = useMemo(() => summarizeScene(scene), [scene]);

  /**
   * Framing for the whole building, in Pascal's coordinates.
   *
   * @pascal-app/viewer hardcodes its camera to [10, 10, 10] and mounts no
   * controls at all — orbit/zoom live in @pascal-app/editor, which we cannot
   * import without dragging its untyped source into the build. On a 40x25 m
   * plate that fixed camera sits *inside* the building with no way out, so we
   * supply our own camera and controls as Viewer children instead.
   */
  const framing = useMemo(() => {
    const b = layout.floor_plan.boundary;
    const width = b.max_point.x - b.min_point.x;
    const depth = b.max_point.y - b.min_point.y;
    const span = Math.max(width, depth, 1);
    // Plan Y maps to Pascal -Z (see pascalConverter's handedness note).
    const cx = (b.min_point.x + b.max_point.x) / 2;
    const cz = -(b.min_point.y + b.max_point.y) / 2;
    return {
      target: [cx, 0, cz] as [number, number, number],
      position: [cx + span * 0.7, span * 0.75, cz + span * 0.7] as [
        number,
        number,
        number,
      ],
      span,
    };
  }, [layout]);

  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  const resetView = useCallback(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.object.position.set(...framing.position);
    controls.target.set(...framing.target);
    controls.update();
  }, [framing]);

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
        store.setScene(scene.nodes as never, scene.rootNodeIds as never, {
          // The store tracks which plugins are installed separately from the
          // global node registry, and unloadScene() clears that list. Since
          // loadPlugin() is memoised it never re-runs, so on a second visit
          // the registry was populated but the store believed no plugins were
          // installed — and nothing rendered. Restate it on every load.
          installedPlugins: [BUILTIN_PLUGIN_ID],
          hasExplicitPluginInstallState: true,
        });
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

  // Deliberately no unloadScene() on unmount.
  //
  // It looks like tidy cleanup but it also wipes installedPlugins and resets
  // hasExplicitPluginInstallState, and because loadPlugin() is memoised at
  // module scope it never re-registers. The result was a blank canvas on the
  // second visit to this tab: the node registry was populated but the store
  // believed nothing was installed, so no renderers mounted.
  //
  // Every mount calls setScene with the full graph anyway, so there is no
  // stale geometry to clean up.

  if (status === 'error') {
    if (fallback) {
      return (
        <div className="relative w-full h-full">
          {fallback}
          <div className="absolute top-4 left-4 z-10 max-w-sm rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 shadow-sm">
            <p className="text-xs font-medium text-amber-900">
              Showing the built-in renderer
            </p>
            <p className="mt-0.5 text-xs text-amber-800">{message}</p>
          </div>
        </div>
      );
    }
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-50">
        <div className="max-w-md text-center px-6">
          <p className="text-sm font-medium text-slate-700">3D view unavailable</p>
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

      <ViewerErrorBoundary fallback={fallback}>
        <Viewer>
          {/* Mounted as children so they land inside the viewer's canvas and
              take over from its fixed default camera. */}
          <PerspectiveCamera
            makeDefault
            position={framing.position}
            fov={50}
            near={0.1}
            far={framing.span * 20}
          />
          <OrbitControls
            ref={controlsRef}
            makeDefault
            target={framing.target}
            enableDamping
            dampingFactor={0.08}
            maxPolarAngle={Math.PI / 2.05}
            minDistance={1}
            maxDistance={framing.span * 5}
          />
        </Viewer>
      </ViewerErrorBoundary>

      {status === 'ready' && (
        <button
          onClick={resetView}
          title="Frame the whole floor"
          className="absolute top-4 right-4 z-10 inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/85 backdrop-blur shadow-md text-sm font-medium text-gray-700 hover:text-gray-900 hover:bg-white transition-all"
        >
          <Maximize2 className="w-4 h-4" />
          Reset view
        </button>
      )}

      <div className="absolute bottom-3 left-3 z-10 rounded-md bg-white/85 backdrop-blur px-3 py-2 text-xs text-slate-600 shadow-sm">
        <span className="font-medium text-slate-800">Pascal viewer</span>
        <span className="mx-2 text-slate-300">|</span>
        {summary.total} nodes
        <span className="mx-2 text-slate-300">|</span>
        {summary.byType.wall ?? 0} walls, {summary.byType.zone ?? 0} zones,{' '}
        {summary.byType.item ?? 0} furniture
      </div>
    </div>
  );
}
