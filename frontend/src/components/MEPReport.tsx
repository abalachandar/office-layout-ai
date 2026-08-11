import { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Wind,
  Zap,
  Droplets,
  Shield,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Wifi,
} from 'lucide-react';
import type { MEPAnalysis } from '../types';
import { getMepReport } from '../utils/api';

interface Props {
  mep: MEPAnalysis;
  projectId: string;
  onBack: () => void;
}

export default function MEPReport({ mep, projectId, onBack }: Props) {
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getMepReport(projectId)
      .then(setReport)
      .catch(() => setReport(null))
      .finally(() => setLoading(false));
  }, [projectId]);

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 mb-6 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to layouts
      </button>

      <h2 className="text-3xl font-bold text-gray-900 mb-2">MEP Architecture Report</h2>
      <p className="text-gray-500 mb-8">
        Mechanical, Electrical, and Plumbing analysis from your floor plan.
      </p>

      {loading ? (
        <div className="flex items-center gap-3 text-gray-500 py-20 justify-center">
          <Loader2 className="w-6 h-6 animate-spin" />
          Loading analysis…
        </div>
      ) : (
        <div className="space-y-8">
          {/* Stats grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <StatCard
              icon={<Wind className="w-5 h-5" />}
              label="HVAC Zones"
              value={report?.hvac_zone_count ?? mep.hvac_zones.length}
              color="blue"
            />
            <StatCard
              icon={<Zap className="w-5 h-5" />}
              label="Electrical Points"
              value={report?.electrical_point_count ?? mep.electrical_points.length}
              color="yellow"
            />
            <StatCard
              icon={<Droplets className="w-5 h-5" />}
              label="Plumbing Points"
              value={report?.plumbing_point_count ?? mep.plumbing_points.length}
              color="cyan"
            />
            <StatCard
              icon={<Shield className="w-5 h-5" />}
              label="Fire Exits"
              value={report?.fire_exit_count ?? mep.fire_exits.length}
              color="red"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <StatCard
              icon={<Zap className="w-5 h-5" />}
              label="Electrical Panels"
              value={report?.electrical_panel_count ?? mep.electrical_panels.length}
              color="amber"
            />
            <StatCard
              icon={<Shield className="w-5 h-5" />}
              label="Sprinklers"
              value={report?.sprinkler_count ?? mep.sprinkler_heads.length}
              color="orange"
            />
            <StatCard
              icon={<Wifi className="w-5 h-5" />}
              label="Data Points"
              value={report?.data_point_count ?? mep.data_points.length}
              color="violet"
            />
            <StatCard
              icon={<CheckCircle2 className="w-5 h-5" />}
              label="Constraints"
              value={mep.constraints.length}
              color="green"
            />
          </div>

          {/* Constraints */}
          <div className="glass rounded-2xl p-6">
            <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              Design Constraints & Compliance Notes
            </h3>
            {mep.constraints.length > 0 ? (
              <ul className="space-y-3">
                {mep.constraints.map((c, i) => (
                  <li key={i} className="flex items-start gap-3 text-sm">
                    <div className="mt-0.5 w-6 h-6 rounded-full bg-amber-50 flex items-center justify-center flex-shrink-0">
                      <span className="text-amber-600 font-bold text-xs">{i + 1}</span>
                    </div>
                    <span className="text-gray-700 leading-relaxed">{c}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-gray-400">
                No explicit MEP constraints detected from the floor plan.
              </p>
            )}
          </div>

          {/* Recommendation */}
          {report?.recommendation && (
            <div className="glass rounded-2xl p-6 border-l-4 border-primary-500">
              <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-primary-500" />
                Recommendation
              </h3>
              <p className="text-sm text-gray-600 leading-relaxed">{report.recommendation}</p>
            </div>
          )}

          {/* MEP Floor Plan overlay */}
          <div className="glass rounded-2xl p-6">
            <h3 className="font-semibold text-gray-900 mb-4">MEP Overlay Map</h3>
            <div className="bg-gray-50 rounded-xl p-4 h-64 flex items-center justify-center">
              <MEPOverlaySVG mep={mep} />
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <Legend color="#3B82F6" label="HVAC Zones" />
              <Legend color="#EAB308" label="Electrical" />
              <Legend color="#06B6D4" label="Plumbing" />
              <Legend color="#EF4444" label="Fire/Sprinkler" />
              <Legend color="#8B5CF6" label="Data Points" />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  color: string;
}) {
  const bgMap: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-600',
    yellow: 'bg-yellow-50 text-yellow-600',
    cyan: 'bg-cyan-50 text-cyan-600',
    red: 'bg-red-50 text-red-600',
    amber: 'bg-amber-50 text-amber-600',
    orange: 'bg-orange-50 text-orange-600',
    violet: 'bg-violet-50 text-violet-600',
    green: 'bg-green-50 text-green-600',
  };
  return (
    <div className="glass rounded-xl p-4">
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${bgMap[color] || bgMap.blue}`}>
        {icon}
      </div>
      <div className="mt-3 text-2xl font-bold text-gray-900">{value}</div>
      <div className="text-xs text-gray-400 mt-0.5">{label}</div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-gray-500">
      <div className="w-3 h-3 rounded-sm" style={{ backgroundColor: color }} />
      {label}
    </div>
  );
}

function MEPOverlaySVG({ mep }: { mep: MEPAnalysis }) {
  const allPts = [
    ...mep.electrical_points,
    ...mep.plumbing_points,
    ...mep.fire_exits,
    ...mep.sprinkler_heads,
    ...mep.data_points,
    ...mep.hvac_zones.flatMap((z) => [z.min_point, z.max_point]),
  ];

  if (allPts.length === 0) {
    return <span className="text-sm text-gray-400">No MEP data to display</span>;
  }

  const xs = allPts.map((p) => p.x);
  const ys = allPts.map((p) => p.y);
  const minX = Math.min(...xs) - 2;
  const minY = Math.min(...ys) - 2;
  const maxX = Math.max(...xs) + 2;
  const maxY = Math.max(...ys) + 2;

  return (
    <svg viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`} className="w-full h-full">
      {mep.hvac_zones.map((z, i) => (
        <rect
          key={`hvac-${i}`}
          x={z.min_point.x}
          y={z.min_point.y}
          width={z.max_point.x - z.min_point.x}
          height={z.max_point.y - z.min_point.y}
          fill="#3B82F6"
          fillOpacity={0.1}
          stroke="#3B82F6"
          strokeWidth={0.1}
          strokeDasharray="0.3 0.2"
        />
      ))}
      {mep.electrical_points.map((p, i) => (
        <circle key={`elec-${i}`} cx={p.x} cy={p.y} r={0.3} fill="#EAB308" />
      ))}
      {mep.plumbing_points.map((p, i) => (
        <circle key={`plumb-${i}`} cx={p.x} cy={p.y} r={0.3} fill="#06B6D4" />
      ))}
      {mep.fire_exits.map((p, i) => (
        <polygon
          key={`fire-${i}`}
          points={`${p.x},${p.y - 0.4} ${p.x - 0.35},${p.y + 0.3} ${p.x + 0.35},${p.y + 0.3}`}
          fill="#EF4444"
        />
      ))}
      {mep.sprinkler_heads.map((p, i) => (
        <circle key={`spr-${i}`} cx={p.x} cy={p.y} r={0.2} fill="none" stroke="#EF4444" strokeWidth={0.1} />
      ))}
      {mep.data_points.map((p, i) => (
        <rect key={`data-${i}`} x={p.x - 0.15} y={p.y - 0.15} width={0.3} height={0.3} fill="#8B5CF6" />
      ))}
    </svg>
  );
}
