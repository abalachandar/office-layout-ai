import { lazy, Suspense, useState } from 'react';
import {
  ArrowLeft,
  Users,
  DoorOpen,
  Gauge,
  DollarSign,
  Leaf,
  Maximize2,
  LayoutGrid,
  Box,
  Building2,
  ChevronRight,
} from 'lucide-react';
import type { GeneratedLayout, Zone } from '../types';
import Scene3D from './Scene3D';

// Pascal's runtime is ~3.7 MB — code-split so it only downloads when the
// Pascal tab is actually opened.
const PascalScene3D = lazy(() => import('./PascalScene3D'));

interface Props {
  layout: GeneratedLayout;
  onBack: () => void;
}

export default function LayoutDetail({ layout, onBack }: Props) {
  const [activeTab, setActiveTab] = useState<'3d' | 'pascal' | '2d'>('3d');
  const [selectedZone, setSelectedZone] = useState<Zone | null>(null);

  return (
    <section className="h-[calc(100vh-4rem)] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-96 bg-white border-r border-gray-200 overflow-y-auto flex-shrink-0">
        <div className="p-6">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 mb-4 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to layouts
          </button>

          <h2 className="text-2xl font-bold text-gray-900">{layout.name}</h2>
          <p className="mt-1 text-sm text-gray-500">{layout.description}</p>

          <div className="mt-4 inline-block px-3 py-1 rounded-full bg-primary-50 text-primary-700 text-xs font-semibold">
            {layout.style.charAt(0).toUpperCase() + layout.style.slice(1)} Style
          </div>
        </div>

        {/* Metrics */}
        <div className="px-6 pb-4 grid grid-cols-2 gap-3">
          <MetricCard icon={<Users className="w-4 h-4" />} label="Capacity" value={`${layout.total_capacity}`} />
          <MetricCard icon={<Gauge className="w-4 h-4" />} label="Desks" value={`${layout.desk_count}`} />
          <MetricCard icon={<DoorOpen className="w-4 h-4" />} label="Meeting Rooms" value={`${layout.meeting_room_count}`} />
          <MetricCard icon={<Maximize2 className="w-4 h-4" />} label="Efficiency" value={`${layout.efficiency_score}%`} />
          <MetricCard
            icon={<DollarSign className="w-4 h-4" />}
            label="Est. Cost"
            value={layout.cost_estimate ? `$${(layout.cost_estimate / 1000).toFixed(0)}k` : '—'}
          />
          <MetricCard
            icon={<Leaf className="w-4 h-4" />}
            label="Carbon"
            value={layout.carbon_estimate ? `${(layout.carbon_estimate / 1000).toFixed(1)}t` : '—'}
          />
        </div>

        <div className="px-6 pb-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
            <LayoutGrid className="w-3.5 h-3.5" />
            Zones ({layout.zones.length})
          </div>
          <div className="space-y-1.5">
            {layout.zones.map((zone, i) => (
              <button
                key={i}
                onClick={() => setSelectedZone(selectedZone === zone ? null : zone)}
                className={`w-full flex items-center gap-3 p-2.5 rounded-xl text-left text-sm transition-all ${
                  selectedZone === zone
                    ? 'bg-primary-50 border border-primary-200'
                    : 'hover:bg-gray-50 border border-transparent'
                }`}
              >
                <div
                  className="w-4 h-4 rounded-md flex-shrink-0"
                  style={{ backgroundColor: zone.color }}
                />
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-gray-900 truncate">{zone.name}</div>
                  <div className="text-xs text-gray-400">
                    {zone.area.toFixed(1)} m² · {zone.capacity} seats · {zone.furniture.length} items
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-gray-300 flex-shrink-0" />
              </button>
            ))}
          </div>
        </div>

        {selectedZone && (
          <div className="px-6 pb-6">
            <div className="p-4 rounded-xl bg-gray-50 border border-gray-200">
              <h4 className="font-semibold text-gray-900">{selectedZone.name}</h4>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-gray-600">
                <div>
                  <span className="font-medium">Type:</span>{' '}
                  {selectedZone.zone_type.replace(/_/g, ' ')}
                </div>
                <div>
                  <span className="font-medium">Area:</span> {selectedZone.area.toFixed(1)} m²
                </div>
                <div>
                  <span className="font-medium">Capacity:</span> {selectedZone.capacity}
                </div>
                <div>
                  <span className="font-medium">Furniture:</span> {selectedZone.furniture.length}
                </div>
              </div>
              <div className="mt-3 text-xs text-gray-500">
                <span className="font-medium">Furniture items:</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {[...new Set(selectedZone.furniture.map((f) => f.furniture_type))].map((ft) => (
                    <span
                      key={ft}
                      className="px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-600"
                    >
                      {ft.replace(/_/g, ' ')}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* Main viewport */}
      <div className="flex-1 relative bg-gradient-to-br from-slate-100 to-slate-200">
        {/* Tab toggle */}
        <div className="absolute top-4 left-4 z-10 flex gap-1 p-1 rounded-xl bg-white/80 backdrop-blur shadow-md">
          <button
            onClick={() => setActiveTab('3d')}
            className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 transition-all ${
              activeTab === '3d'
                ? 'bg-primary-600 text-white shadow'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Box className="w-4 h-4" />
            3D View
          </button>
          <button
            onClick={() => setActiveTab('pascal')}
            className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 transition-all ${
              activeTab === 'pascal'
                ? 'bg-primary-600 text-white shadow'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Building2 className="w-4 h-4" />
            Pascal
          </button>
          <button
            onClick={() => setActiveTab('2d')}
            className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 transition-all ${
              activeTab === '2d'
                ? 'bg-primary-600 text-white shadow'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            2D Plan
          </button>
        </div>

        {activeTab === '3d' && <Scene3D layout={layout} />}
        {activeTab === 'pascal' && (
          <Suspense
            fallback={
              <div className="w-full h-full flex items-center justify-center bg-slate-50">
                <p className="text-sm text-slate-500">Loading Pascal renderer…</p>
              </div>
            }
          >
            <PascalScene3D layout={layout} />
          </Suspense>
        )}
        {activeTab === '2d' && <FloorPlan2D layout={layout} />}
      </div>
    </section>
  );
}

function MetricCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="p-3 rounded-xl bg-gray-50 border border-gray-100">
      <div className="flex items-center gap-1.5 text-gray-400 mb-1">
        {icon}
        <span className="text-xs">{label}</span>
      </div>
      <div className="text-lg font-bold text-gray-900">{value}</div>
    </div>
  );
}

function FloorPlan2D({ layout }: { layout: GeneratedLayout }) {
  const fp = layout.floor_plan;
  const bx = fp.boundary.min_point.x;
  const by = fp.boundary.min_point.y;
  const bw = fp.boundary.max_point.x - bx;
  const bh = fp.boundary.max_point.y - by;
  const pad = 3;

  return (
    <div className="w-full h-full flex items-center justify-center p-8">
      <svg
        viewBox={`${bx - pad} ${by - pad} ${bw + pad * 2} ${bh + pad * 2}`}
        className="max-w-full max-h-full"
        style={{ filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.05))' }}
      >
        <rect x={bx} y={by} width={bw} height={bh} fill="#FFFFFF" stroke="#334155" strokeWidth={0.2} rx={0.3} />

        {layout.zones.map((z, i) => {
          const zw = z.boundary.max_point.x - z.boundary.min_point.x;
          const zh = z.boundary.max_point.y - z.boundary.min_point.y;
          return (
            <g key={i}>
              <rect
                x={z.boundary.min_point.x}
                y={z.boundary.min_point.y}
                width={zw}
                height={zh}
                fill={z.color}
                stroke="#64748B"
                strokeWidth={0.08}
                rx={0.15}
              />
              <text
                x={z.boundary.min_point.x + zw / 2}
                y={z.boundary.min_point.y + zh / 2 - 0.3}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={0.55}
                fontWeight="700"
                fill="#1E293B"
              >
                {z.name}
              </text>
              <text
                x={z.boundary.min_point.x + zw / 2}
                y={z.boundary.min_point.y + zh / 2 + 0.5}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={0.35}
                fill="#64748B"
              >
                {z.area.toFixed(0)} m² · {z.capacity} seats
              </text>
            </g>
          );
        })}

        {layout.zones.flatMap((zone) =>
          zone.furniture.map((f, j) => {
            const fill = f.color || '#CCC';
            return (
              <rect
                key={`f-${zone.name}-${j}`}
                x={f.position.x - f.width / 2}
                y={f.position.y - f.depth / 2}
                width={f.width}
                height={f.depth}
                fill={fill}
                stroke="#475569"
                strokeWidth={0.03}
                rx={0.05}
                opacity={0.75}
                transform={`rotate(${f.rotation || 0}, ${f.position.x}, ${f.position.y})`}
              />
            );
          }),
        )}

        {fp.walls.map((w, i) => (
          <line
            key={`w-${i}`}
            x1={w.start.x}
            y1={w.start.y}
            x2={w.end.x}
            y2={w.end.y}
            stroke={w.is_exterior ? '#0F172A' : '#475569'}
            strokeWidth={w.is_exterior ? 0.2 : 0.12}
          />
        ))}

        {fp.doors.map((d, i) => (
          <circle key={`d-${i}`} cx={d.position.x} cy={d.position.y} r={0.35} fill="#FDE68A" stroke="#F59E0B" strokeWidth={0.06} />
        ))}
        {fp.windows.map((w, i) => (
          <circle key={`win-${i}`} cx={w.position.x} cy={w.position.y} r={0.25} fill="#BFDBFE" stroke="#3B82F6" strokeWidth={0.06} />
        ))}
      </svg>
    </div>
  );
}
