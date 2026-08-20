import {
  Users,
  DoorOpen,
  Gauge,
  DollarSign,
  Leaf,
  Eye,
  Activity,
  FileType,
  Maximize2,
  Columns3,
  PanelsTopLeft,
  Ruler,
} from 'lucide-react';
import type { FloorPlan, GeneratedLayout } from '../types';

interface Props {
  layouts: GeneratedLayout[];
  onSelect: (l: GeneratedLayout) => void;
  onViewMep: () => void;
  projectId: string;
  floorPlan?: FloorPlan;
  fileName?: string;
}

const ZONE_ICONS: Record<string, string> = {
  work_area: '💻',
  meeting_room: '🤝',
  pantry: '☕',
  common_area: '🛋️',
  reception: '🏢',
  executive_cabin: '👔',
  server_room: '🖥️',
  phone_booth: '📞',
  collaboration_zone: '💡',
  wellness_room: '🧘',
};

export default function LayoutGallery({
  layouts,
  onSelect,
  onViewMep,
  floorPlan,
  fileName,
}: Props) {
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      {floorPlan && <ParseSummary fp={floorPlan} fileName={fileName} />}

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-10 gap-4">
        <div>
          <h2 className="text-3xl font-bold text-gray-900">Generated Layouts</h2>
          <p className="mt-1 text-gray-500">
            {layouts.length} layout variant{layouts.length !== 1 ? 's' : ''} generated.
            Select one to explore in 3D.
          </p>
        </div>
        <button
          onClick={onViewMep}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gray-900 text-white font-medium text-sm hover:bg-gray-800 transition-colors"
        >
          <Activity className="w-4 h-4" />
          MEP Report
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
        {layouts.map((layout) => (
          <LayoutCard key={layout.layout_id} layout={layout} onSelect={onSelect} />
        ))}
      </div>
    </section>
  );
}

/**
 * What the parser actually pulled out of the DXF.
 *
 * Without this the app jumps straight from "upload" to "here are your
 * layouts" and the parsing step — the part that does the real work — is
 * invisible.
 */
function ParseSummary({ fp, fileName }: { fp: FloorPlan; fileName?: string }) {
  const width = fp.boundary.max_point.x - fp.boundary.min_point.x;
  const height = fp.boundary.max_point.y - fp.boundary.min_point.y;

  const items = [
    { icon: PanelsTopLeft, label: 'Walls', value: fp.walls.length },
    { icon: DoorOpen, label: 'Doors', value: fp.doors.length },
    { icon: Maximize2, label: 'Windows', value: fp.windows.length },
    { icon: Columns3, label: 'Columns', value: fp.columns.length },
  ];

  const exteriorWalls = fp.walls.filter((w) => w.is_exterior).length;

  return (
    <div className="mb-10 rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3 border-b border-gray-100 bg-gray-50">
        <FileType className="w-4 h-4 text-primary-600" />
        <span className="text-sm font-semibold text-gray-900">
          Parsed from {fileName ?? 'floor plan'}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-x divide-y sm:divide-y-0 divide-gray-100">
        {items.map(({ icon: Icon, label, value }) => (
          <div key={label} className="px-5 py-4">
            <div className="flex items-center gap-1.5 text-gray-400">
              <Icon className="w-3.5 h-3.5" />
              <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
            </div>
            <p className="mt-1 text-2xl font-bold text-gray-900">{value}</p>
          </div>
        ))}

        <div className="px-5 py-4">
          <div className="flex items-center gap-1.5 text-gray-400">
            <Ruler className="w-3.5 h-3.5" />
            <span className="text-xs font-medium uppercase tracking-wide">Plate</span>
          </div>
          <p className="mt-1 text-2xl font-bold text-gray-900">
            {width.toFixed(1)}
            <span className="text-base font-medium text-gray-400"> × </span>
            {height.toFixed(1)}
            <span className="text-base font-medium text-gray-400"> m</span>
          </p>
        </div>

        <div className="px-5 py-4">
          <div className="flex items-center gap-1.5 text-gray-400">
            <Gauge className="w-3.5 h-3.5" />
            <span className="text-xs font-medium uppercase tracking-wide">Area</span>
          </div>
          <p className="mt-1 text-2xl font-bold text-gray-900">
            {Math.round(fp.total_area).toLocaleString()}
            <span className="text-base font-medium text-gray-400"> m²</span>
          </p>
        </div>
      </div>

      <div className="px-5 py-2.5 border-t border-gray-100 bg-gray-50 text-xs text-gray-500">
        {exteriorWalls} exterior / {fp.walls.length - exteriorWalls} interior walls
        <span className="mx-2 text-gray-300">·</span>
        units normalised to {fp.unit ?? 'meters'}
        <span className="mx-2 text-gray-300">·</span>
        floor height {(fp.floor_height ?? 3).toFixed(1)} m
      </div>
    </div>
  );
}

function LayoutCard({
  layout,
  onSelect,
}: {
  layout: GeneratedLayout;
  onSelect: (l: GeneratedLayout) => void;
}) {
  const zoneTypes = [...new Set(layout.zones.map((z) => z.zone_type))];

  return (
    <div className="glass rounded-2xl overflow-hidden hover:shadow-xl hover:-translate-y-1 transition-all group">
      {/* Mini floor plan preview */}
      <div className="h-48 bg-gradient-to-br from-gray-50 to-gray-100 relative overflow-hidden">
        <MiniFloorPlan layout={layout} />
        <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-white/90 backdrop-blur text-xs font-semibold text-gray-700 shadow-sm">
          {layout.style.charAt(0).toUpperCase() + layout.style.slice(1)}
        </div>
        <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-primary-600/90 backdrop-blur text-xs font-semibold text-white shadow-sm">
          {layout.efficiency_score}% efficient
        </div>
      </div>

      <div className="p-5">
        <h3 className="text-lg font-bold text-gray-900">{layout.name}</h3>
        <p className="mt-1 text-sm text-gray-500 line-clamp-2">{layout.description}</p>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Stat icon={<Users className="w-4 h-4" />} label="Capacity" value={`${layout.total_capacity}`} />
          <Stat icon={<DoorOpen className="w-4 h-4" />} label="Meeting Rooms" value={`${layout.meeting_room_count}`} />
          <Stat icon={<Gauge className="w-4 h-4" />} label="Desks" value={`${layout.desk_count}`} />
          <Stat
            icon={<DollarSign className="w-4 h-4" />}
            label="Est. Cost"
            value={layout.cost_estimate ? `$${(layout.cost_estimate / 1000).toFixed(0)}k` : '—'}
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {zoneTypes.map((zt) => (
            <span
              key={zt}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-100 text-xs text-gray-600"
            >
              {ZONE_ICONS[zt] || '📐'}{' '}
              {zt.replace(/_/g, ' ')}
            </span>
          ))}
        </div>

        {layout.carbon_estimate && (
          <div className="mt-3 flex items-center gap-1.5 text-xs text-green-600">
            <Leaf className="w-3.5 h-3.5" />
            {(layout.carbon_estimate / 1000).toFixed(1)} tonnes CO₂e
          </div>
        )}

        <button
          onClick={() => onSelect(layout)}
          className="mt-5 w-full py-2.5 rounded-xl bg-gradient-to-r from-primary-600 to-purple-600 text-white font-semibold text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2"
        >
          <Eye className="w-4 h-4" />
          View in 3D
        </button>
      </div>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="text-primary-500">{icon}</div>
      <div>
        <div className="text-xs text-gray-400">{label}</div>
        <div className="text-sm font-semibold text-gray-900">{value}</div>
      </div>
    </div>
  );
}

function MiniFloorPlan({ layout }: { layout: GeneratedLayout }) {
  const fp = layout.floor_plan;
  const bx = fp.boundary.min_point.x;
  const by = fp.boundary.min_point.y;
  const bw = fp.boundary.max_point.x - bx;
  const bh = fp.boundary.max_point.y - by;

  const pad = 2;
  const vbW = bw + pad * 2;
  const vbH = bh + pad * 2;

  // Render work_area first so smaller zones appear on top
  const sortedZones = [...layout.zones].sort((a, b) => {
    if (a.zone_type === 'work_area') return -1;
    if (b.zone_type === 'work_area') return 1;
    return 0;
  });

  return (
    <svg
      viewBox={`${bx - pad} ${by - pad} ${vbW} ${vbH}`}
      className="w-full h-full"
      preserveAspectRatio="xMidYMid meet"
    >
      <rect
        x={bx}
        y={by}
        width={bw}
        height={bh}
        fill="#F8FAFC"
        stroke="#CBD5E1"
        strokeWidth={0.2}
      />
      {sortedZones.map((z, i) => (
        <g key={i}>
          <rect
            x={z.boundary.min_point.x}
            y={z.boundary.min_point.y}
            width={z.boundary.max_point.x - z.boundary.min_point.x}
            height={z.boundary.max_point.y - z.boundary.min_point.y}
            fill={z.color}
            fillOpacity={z.zone_type === 'work_area' ? 0.5 : 0.9}
            stroke="#94A3B8"
            strokeWidth={0.1}
            rx={0.2}
          />
          <text
            x={(z.boundary.min_point.x + z.boundary.max_point.x) / 2}
            y={(z.boundary.min_point.y + z.boundary.max_point.y) / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={0.8}
            fill="#475569"
            fontWeight="600"
          >
            {z.name.length > 12 ? z.name.slice(0, 12) + '…' : z.name}
          </text>
        </g>
      ))}
      {fp.walls.map((w, i) => (
        <line
          key={`w-${i}`}
          x1={w.start.x}
          y1={w.start.y}
          x2={w.end.x}
          y2={w.end.y}
          stroke={w.is_exterior ? '#1E293B' : '#64748B'}
          strokeWidth={w.is_exterior ? 0.25 : 0.15}
        />
      ))}
    </svg>
  );
}
