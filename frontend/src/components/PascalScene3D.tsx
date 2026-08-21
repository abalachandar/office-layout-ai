/**
 * PascalScene3D — an editable 3D view of a generated layout, built on Pascal's
 * engine (https://github.com/pascalorg/editor).
 *
 * This mounts Pascal's own embed surface — Grid, ToolManager and
 * NodeArrowHandles — on top of a bare <Viewer>. That is the integration path
 * Pascal documents for hosts that want authentic selection handles and build
 * tools inside their own UI rather than Pascal's full editor shell. So it is
 * their geometry engine and their tools, with our chrome and our metrics.
 *
 * Furniture renders as real GLB models from Pascal's catalog, streamed from
 * their CDN, so this view needs network access.
 *
 * Edits live in Pascal's scene store and are not yet persisted back to our
 * backend — reload and you are back to the generated layout.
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
import { Viewer, useViewer } from '@pascal-app/viewer';
// NOTE: MoveTool is deliberately not imported. ToolManager renders it
// internally, and mounting a second copy double-registers the mover.
import { Grid, NodeArrowHandles, ToolManager, useEditor } from '@pascal-app/editor';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import {
  Maximize2,
  Minus,
  MousePointer2,
  RotateCcw,
  Square,
} from 'lucide-react';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';

import { layoutToPascalScene, summarizeScene } from '../utils/pascalConverter';
import type { GeneratedLayout } from '../types';

interface Props {
  layout: GeneratedLayout;
  /**
   * Rendered when Pascal cannot start at all (no WebGPU, or the viewer throws
   * during render). Lets the single 3D tab degrade to the built-in renderer
   * instead of showing an error where the model should be.
   */
  fallback?: ReactNode;
}

/** The built-in node registry is global; load it once before any Viewer mounts. */
let pluginLoad: Promise<unknown> | null = null;
function ensurePluginLoaded(): Promise<unknown> {
  if (!pluginLoad) pluginLoad = Promise.resolve(loadPlugin(builtinPlugin));
  return pluginLoad;
}

function webGpuSupported(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

/**
 * Can a WebGPU device actually be acquired?
 *
 * `'gpu' in navigator` only says the API exists. Plenty of machines expose it
 * and then fail to return an adapter, at which point three falls back to
 * WebGLRenderer — and Pascal's editing overlays, which build TSL node
 * materials, cannot run there.
 */
async function webGpuUsable(): Promise<boolean> {
  const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } })
    .gpu;
  if (!gpu) return false;
  try {
    return Boolean(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

/**
 * Reports which renderer Pascal actually ended up with.
 *
 * This is the decisive fact: the editing overlays throw inside useFrame on a
 * WebGL context, and a throw there escapes React error boundaries entirely
 * (it is outside the render phase), taking the whole app down. So the tools
 * are only mounted once we have confirmed WebGPU is live — detection has to
 * come before mounting, not after.
 */
function RendererProbe({ onDetect }: { onDetect: (isWebGPU: boolean, name: string) => void }) {
  const gl = useThree((s) => s.gl) as unknown as {
    isWebGPURenderer?: boolean;
    constructor: { name: string };
  };
  useEffect(() => {
    const name = gl?.constructor?.name ?? 'unknown';
    onDetect(Boolean(gl?.isWebGPURenderer) || name.includes('WebGPU'), name);
  }, [gl, onDetect]);
  return null;
}

type ToolId = 'select' | 'wall' | 'zone';

const TOOLS: { id: ToolId; label: string; icon: typeof MousePointer2 }[] = [
  { id: 'select', label: 'Select', icon: MousePointer2 },
  { id: 'wall', label: 'Wall', icon: Minus },
  { id: 'zone', label: 'Zone', icon: Square },
];

/**
 * Pascal's renderer does substantial GPU setup during render. Without a
 * boundary any failure there unmounts the whole app — a white page needing a
 * reload. Contain it, and show the error instead of swallowing it.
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
              3D editor failed to render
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
 * Isolates Pascal's editing overlays from the scene itself.
 *
 * Grid and NodeArrowHandles build TSL node materials (`three/tsl`,
 * `MeshBasicNodeMaterial` from `three/webgpu`), which only work under the
 * WebGPU renderer. On a machine that falls back to WebGL they throw, and
 * without this boundary they take the whole viewer with them — the scene
 * renders fine on its own, so losing the tools should not cost the view.
 */
class EditorOverlayBoundary extends Component<
  { children: ReactNode; onFail: (error: Error) => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error('[PascalScene3D] editing tools unavailable:', error);
    this.props.onFail(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function PascalScene3D({ layout, fallback }: Props) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  // Errors thrown inside the render loop never reach a React error boundary,
  // so they are trapped at the window level and shown here instead of only
  // appearing in DevTools.
  const [fatal, setFatal] = useState<{ message: string; stack: string } | null>(
    null,
  );
  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [reloadKey, setReloadKey] = useState(0);
  const [toolsFailed, setToolsFailed] = useState<string | null>(null);
  // null = not yet determined. Tools mount only once this is true.
  const [webGpuLive, setWebGpuLive] = useState<boolean | null>(null);
  const [rendererName, setRendererName] = useState('');

  const handleRendererDetected = useCallback((isWebGPU: boolean, name: string) => {
    setRendererName(name);
    setWebGpuLive(isWebGPU);
    if (!isWebGPU) {
      setToolsFailed(
        `Pascal is running ${name}. Its editing tools build TSL node materials ` +
          'that require the WebGPU renderer.',
      );
    }
  }, []);

  // Trap anything that escapes React while this view is mounted: render-loop
  // throws, async failures inside the renderer, rejected GPU promises.
  useEffect(() => {
    const record = (msg: string, stack: string) => {
      setFatal((prev) => prev ?? { message: msg, stack });
    };
    const onError = (e: ErrorEvent) => {
      record(
        e.error?.message ?? e.message ?? 'Unknown error',
        e.error?.stack ?? `${e.filename}:${e.lineno}:${e.colno}`,
      );
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason as { message?: string; stack?: string } | undefined;
      record(r?.message ?? String(e.reason), r?.stack ?? '');
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  const handleOverlayFailure = useCallback((error: Error) => {
    setToolsFailed(error.message);
    // Fall back to plain viewing rather than leaving a dead tool armed.
    try {
      useEditor.getState().setTool(null);
      useEditor.getState().setMode('select');
    } catch {
      /* store may be gone */
    }
    setActiveTool('select');
  }, []);

  const scene = useMemo(
    () => layoutToPascalScene(layout),
    // reloadKey lets Reset rebuild from the original layout, discarding edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout, reloadKey],
  );
  const baseline = useMemo(() => Object.keys(scene.nodes).length, [scene]);

  // Live from Pascal's store, so edits are visibly landing.
  const liveCount = useScene((s) => Object.keys(s.nodes).length);

  // Pascal's build tools and mover own the pointer while active. drei's
  // OrbitControls knows nothing about that, so dragging a wall would also
  // orbit the camera unless we stand down. `inputDragging` is the flag Pascal
  // documents for cooperating with a host's camera controls.
  const inputDragging = useViewer((s) => s.inputDragging);
  const cameraLocked = activeTool !== 'select' || inputDragging;

  /**
   * Framing for the whole building, in Pascal's coordinates.
   *
   * @pascal-app/viewer hardcodes its camera to [10, 10, 10] and mounts no
   * controls, so on a 40x25 m plate it sits inside the building with no way
   * out. We supply camera and controls as Viewer children instead.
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

    void webGpuUsable().then((ok) => {
      if (cancelled || ok) return;
      // The API exists but no adapter came back, so three will fall back to
      // WebGL and the editing overlays cannot run. Say so before the probe
      // confirms it, so the palette never appears armed-but-doomed.
      setWebGpuLive(false);
      setToolsFailed(
        'No WebGPU adapter available on this machine, so Pascal falls back to ' +
          'WebGL. Viewing works; editing tools do not.',
      );
    });

    ensurePluginLoaded()
      .then(() => {
        if (cancelled) return;

        const store = useScene.getState();
        store.setReadOnly(false); // editable — the whole point
        store.setScene(scene.nodes as never, scene.rootNodeIds as never);

        // Build tools place onto useViewer.selection.levelId, so a building
        // and level must be selected before any tool will do anything.
        const all = Object.values(scene.nodes);
        const building = all.find((n) => n.type === 'building');
        const level = all.find((n) => n.type === 'level');
        useViewer.getState().setSelection({
          buildingId: (building?.id ?? null) as never,
          levelId: (level?.id ?? null) as never,
          zoneId: null,
          selectedIds: [],
        });

        const editor = useEditor.getState();
        editor.setMode('select');
        editor.setTool(null);
        setActiveTool('select');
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

  // Drop the scene and disarm any tool on unmount, so switching layouts cannot
  // leave stale geometry or an armed tool in the shared stores.
  useEffect(() => {
    return () => {
      try {
        useEditor.getState().setTool(null);
        useEditor.getState().setMode('select');
        useScene.getState().unloadScene();
      } catch {
        /* stores may already be torn down */
      }
    };
  }, []);

  const selectTool = useCallback((id: ToolId) => {
    const editor = useEditor.getState();
    if (id === 'select') {
      editor.setMode('select');
      editor.setTool(null);
    } else {
      editor.setMode('build');
      editor.setTool(id);
    }
    setActiveTool(id);
  }, []);

  // A render-loop failure leaves the canvas dead, so stop rendering the Viewer
  // and show the error instead of a frozen or blank scene.
  if (fatal) {
    return (
      <div className="w-full h-full overflow-auto bg-slate-50 p-6">
        <div className="max-w-2xl mx-auto">
          <p className="text-sm font-semibold text-slate-800">
            The 3D editor crashed
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Copy this and send it over — it names the actual failure.
          </p>
          <button
            onClick={() =>
              void navigator.clipboard?.writeText(
                `${fatal.message}\n\n${fatal.stack}`,
              )
            }
            className="mt-3 px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-medium hover:bg-slate-700"
          >
            Copy error
          </button>
          <pre className="mt-3 text-xs bg-white border border-slate-200 text-slate-700 rounded-lg p-3 overflow-auto whitespace-pre-wrap">
            {fatal.message}
            {fatal.stack ? `\n\n${fatal.stack}` : ''}
          </pre>
          <p className="mt-3 text-xs text-slate-400">
            Renderer: {rendererName || 'not detected'} · WebGPU:{' '}
            {webGpuLive === null ? 'undetermined' : String(webGpuLive)}
          </p>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    // Degrade to the built-in renderer rather than showing an error panel
    // where the model should be.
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
          <p className="text-sm font-medium text-slate-700">3D editor unavailable</p>
          <p className="mt-2 text-sm text-slate-500">{message}</p>
        </div>
      </div>
    );
  }

  const edited = status === 'ready' && liveCount !== baseline;

  return (
    <div className="relative w-full h-full">
      {status === 'loading' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-50">
          <p className="text-sm text-slate-500">Loading editor…</p>
        </div>
      )}

      {toolsFailed && (
        <div className="absolute top-4 left-4 z-10 max-w-sm rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 shadow-sm">
          <p className="text-xs font-medium text-amber-900">
            Editing tools unavailable — view only
          </p>
          <p className="mt-0.5 text-xs text-amber-800">
            Pascal’s tools need the WebGPU renderer. {toolsFailed}
          </p>
        </div>
      )}

      {/* Our chrome, driving Pascal's tools */}
      <div className="absolute top-4 right-4 z-10 flex flex-col gap-1 p-1 rounded-xl bg-white/85 backdrop-blur shadow-md">
        {webGpuLive === true && !toolsFailed && TOOLS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => selectTool(id)}
            title={
              id === 'select'
                ? 'Select and move objects'
                : `Draw a ${label.toLowerCase()}`
            }
            className={`px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-all ${
              activeTool === id
                ? 'bg-primary-600 text-white shadow'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}

        {webGpuLive === true && !toolsFailed && <div className="h-px bg-gray-200 my-1" />}

        <button
          onClick={resetView}
          title="Frame the whole floor"
          className="px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-all"
        >
          <Maximize2 className="w-4 h-4" />
          Fit
        </button>
        <button
          onClick={() => {
            selectTool('select');
            setReloadKey((k) => k + 1);
          }}
          title="Discard edits and regenerate from the layout"
          className="px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-all"
        >
          <RotateCcw className="w-4 h-4" />
          Reset
        </button>
      </div>

      <ViewerErrorBoundary fallback={fallback}>
        <Viewer renderContext="editor">
          {/* Ours: framing and navigation. */}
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
            enabled={!cameraLocked}
            enableDamping
            dampingFactor={0.08}
            maxPolarAngle={Math.PI / 2.05}
            minDistance={1}
            maxDistance={framing.span * 5}
          />

          {/* Pascal's: the actual editing surface. Grid raycasts the pointer
              and emits the grid:move / grid:click events the build tools
              consume — without it the tools mount but never track the cursor.
              ToolManager renders MoveTool itself, so we must not mount it
              again. These use TSL node materials and need the WebGPU
              renderer, hence the separate boundary: if they fail, the scene
              itself still draws. */}
          <RendererProbe onDetect={handleRendererDetected} />

          {webGpuLive === true && (
            <EditorOverlayBoundary onFail={handleOverlayFailure}>
              <Grid />
              <ToolManager />
              <NodeArrowHandles />
            </EditorOverlayBoundary>
          )}
        </Viewer>
      </ViewerErrorBoundary>

      <div className="absolute bottom-3 left-3 z-10 rounded-md bg-white/85 backdrop-blur px-3 py-2 text-xs text-slate-600 shadow-sm">
        <span className="font-medium text-slate-800">Pascal editor</span>
        <span className="mx-2 text-slate-300">|</span>
        {liveCount} nodes
        {edited && (
          <>
            <span className="mx-2 text-slate-300">|</span>
            <span className="text-amber-600 font-medium">
              edited ({liveCount > baseline ? '+' : ''}
              {liveCount - baseline})
            </span>
          </>
        )}
        <span className="mx-2 text-slate-300">|</span>
        <span className="text-slate-400">
          {summary(scene)}
          {rendererName ? ` · ${rendererName}` : ''}
          {webGpuLive === true ? ' · edits are not saved yet' : ' · view only'}
        </span>
      </div>
    </div>
  );
}

function summary(scene: ReturnType<typeof layoutToPascalScene>): string {
  const s = summarizeScene(scene);
  return `${s.byType.wall ?? 0} walls, ${s.byType.zone ?? 0} zones, ${
    s.byType.item ?? 0
  } furniture`;
}
