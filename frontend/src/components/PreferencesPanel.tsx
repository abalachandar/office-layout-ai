import {
  Users,
  DoorOpen,
  Coffee,
  Phone,
  Server,
  Armchair,
  Briefcase,
  Heart,
  Palette,
  Loader2,
  AlertCircle,
  FileText,
  Sparkles,
} from 'lucide-react';
import type { DesignStyle, LayoutPreferences } from '../types';

interface Props {
  prefs: LayoutPreferences;
  onChange: (p: LayoutPreferences) => void;
  onGenerate: () => void;
  loading: boolean;
  error: string | null;
  fileName?: string;
}

const STYLES: { value: DesignStyle; label: string; desc: string }[] = [
  { value: 'modern', label: 'Modern', desc: 'Clean lines, neutral tones' },
  { value: 'industrial', label: 'Industrial', desc: 'Raw materials, warm accents' },
  { value: 'minimalist', label: 'Minimalist', desc: 'White space, simplicity' },
  { value: 'biophilic', label: 'Biophilic', desc: 'Plants, natural materials' },
  { value: 'corporate', label: 'Corporate', desc: 'Professional, refined' },
  { value: 'startup', label: 'Startup', desc: 'Vibrant, energetic' },
  { value: 'coworking', label: 'Coworking', desc: 'Flexible, community-driven' },
];

export default function PreferencesPanel({
  prefs,
  onChange,
  onGenerate,
  loading,
  error,
  fileName,
}: Props) {
  const set = <K extends keyof LayoutPreferences>(key: K, val: LayoutPreferences[K]) =>
    onChange({ ...prefs, [key]: val });

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="text-center mb-10">
        <h2 className="text-3xl font-bold text-gray-900">Configure Your Layout</h2>
        {fileName && (
          <div className="mt-3 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-green-50 text-green-700 text-sm font-medium">
            <FileText className="w-4 h-4" />
            {fileName}
          </div>
        )}
        {!fileName && (
          <p className="mt-2 text-gray-500">Demo mode — 40m × 25m rectangular floor plan</p>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Left column: capacity & rooms */}
        <div className="space-y-6">
          <div className="glass rounded-2xl p-6">
            <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <Users className="w-5 h-5 text-primary-500" />
              Capacity & Density
            </h3>
            <div className="space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-gray-700">Headcount</span>
                <input
                  type="range"
                  min={5}
                  max={300}
                  value={prefs.headcount}
                  onChange={(e) => set('headcount', +e.target.value)}
                  className="w-full mt-1 accent-primary-600"
                />
                <div className="flex justify-between text-xs text-gray-400 mt-1">
                  <span>5</span>
                  <span className="font-semibold text-primary-600 text-sm">{prefs.headcount} people</span>
                  <span>300</span>
                </div>
              </label>

              <label className="block">
                <span className="text-sm font-medium text-gray-700">Open Desk Ratio</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(prefs.open_desk_ratio * 100)}
                  onChange={(e) => set('open_desk_ratio', +e.target.value / 100)}
                  className="w-full mt-1 accent-primary-600"
                />
                <div className="flex justify-between text-xs text-gray-400 mt-1">
                  <span>All standing</span>
                  <span className="font-semibold text-primary-600 text-sm">
                    {Math.round(prefs.open_desk_ratio * 100)}% open desks
                  </span>
                  <span>All open</span>
                </div>
              </label>

              <div>
                <span className="text-sm font-medium text-gray-700">Density</span>
                <div className="flex gap-2 mt-2">
                  {(['compact', 'standard', 'spacious'] as const).map((d) => (
                    <button
                      key={d}
                      onClick={() => set('density', d)}
                      className={`flex-1 py-2 rounded-lg text-sm font-medium transition-all ${
                        prefs.density === d
                          ? 'bg-primary-600 text-white shadow-md'
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      {d.charAt(0).toUpperCase() + d.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="glass rounded-2xl p-6">
            <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <DoorOpen className="w-5 h-5 text-primary-500" />
              Rooms & Zones
            </h3>
            <div className="space-y-3">
              <NumberRow
                label="Meeting Rooms"
                value={prefs.meeting_rooms}
                onChange={(v) => set('meeting_rooms', v)}
                max={20}
              />
              <NumberRow
                label="Executive Cabins"
                value={prefs.executive_cabins}
                onChange={(v) => set('executive_cabins', v)}
                max={10}
              />
              <NumberRow
                label="Phone Booths"
                value={prefs.phone_booth_count}
                onChange={(v) => set('phone_booth_count', v)}
                max={10}
              />
              <NumberRow
                label="Layout Variants"
                value={prefs.layout_count}
                onChange={(v) => set('layout_count', v)}
                min={1}
                max={5}
              />
            </div>
          </div>
        </div>

        {/* Right column: toggles & style */}
        <div className="space-y-6">
          <div className="glass rounded-2xl p-6">
            <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <Armchair className="w-5 h-5 text-primary-500" />
              Amenities
            </h3>
            <div className="space-y-3">
              <Toggle
                icon={<Coffee className="w-4 h-4" />}
                label="Pantry / Cafeteria"
                checked={prefs.has_pantry}
                onChange={(v) => set('has_pantry', v)}
              />
              <Toggle
                icon={<Briefcase className="w-4 h-4" />}
                label="Reception Area"
                checked={prefs.has_reception}
                onChange={(v) => set('has_reception', v)}
              />
              <Toggle
                icon={<Phone className="w-4 h-4" />}
                label="Phone Booths"
                checked={prefs.has_phone_booths}
                onChange={(v) => set('has_phone_booths', v)}
              />
              <Toggle
                icon={<Server className="w-4 h-4" />}
                label="Server / IT Room"
                checked={prefs.has_server_room}
                onChange={(v) => set('has_server_room', v)}
              />
              <Toggle
                icon={<Users className="w-4 h-4" />}
                label="Collaboration Zones"
                checked={prefs.has_collaboration_zones}
                onChange={(v) => set('has_collaboration_zones', v)}
              />
              <Toggle
                icon={<Heart className="w-4 h-4" />}
                label="Wellness Room"
                checked={prefs.has_wellness_room}
                onChange={(v) => set('has_wellness_room', v)}
              />
            </div>
          </div>

          <div className="glass rounded-2xl p-6">
            <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <Palette className="w-5 h-5 text-primary-500" />
              Design Style
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {STYLES.map((s) => (
                <button
                  key={s.value}
                  onClick={() => set('design_style', s.value)}
                  className={`p-3 rounded-xl text-left transition-all ${
                    prefs.design_style === s.value
                      ? 'bg-primary-50 border-2 border-primary-400 shadow-sm'
                      : 'bg-gray-50 border-2 border-transparent hover:border-gray-200'
                  }`}
                >
                  <div className="text-sm font-semibold text-gray-900">{s.label}</div>
                  <div className="text-xs text-gray-400 mt-0.5">{s.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="mt-6 flex items-center gap-2 text-red-600 bg-red-50 rounded-xl px-4 py-3 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          {error}
        </div>
      )}

      <div className="mt-10 text-center">
        <button
          onClick={onGenerate}
          disabled={loading}
          className="px-10 py-4 rounded-xl bg-gradient-to-r from-primary-600 to-purple-600 text-white font-bold text-lg shadow-lg shadow-primary-200 hover:shadow-xl hover:-translate-y-0.5 transition-all disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center gap-2"
        >
          {loading ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Generating Layouts…
            </>
          ) : (
            <>
              <Sparkles className="w-5 h-5" />
              Generate {prefs.layout_count} Layout{prefs.layout_count > 1 ? 's' : ''}
            </>
          )}
        </button>
      </div>
    </section>
  );
}

function Toggle({
  icon,
  label,
  checked,
  onChange,
}: {
  icon: React.ReactNode;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between cursor-pointer group">
      <span className="flex items-center gap-2 text-sm text-gray-700 group-hover:text-gray-900">
        {icon}
        {label}
      </span>
      <div
        className={`relative w-10 h-6 rounded-full transition-colors ${
          checked ? 'bg-primary-600' : 'bg-gray-300'
        }`}
        onClick={() => onChange(!checked)}
      >
        <div
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-4' : ''
          }`}
        />
      </div>
    </label>
  );
}

function NumberRow({
  label,
  value,
  onChange,
  min = 0,
  max = 20,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm text-gray-700">{label}</span>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange(Math.max(min, value - 1))}
          className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 font-bold transition-colors"
        >
          −
        </button>
        <span className="w-8 text-center font-semibold text-gray-900">{value}</span>
        <button
          onClick={() => onChange(Math.min(max, value + 1))}
          className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 font-bold transition-colors"
        >
          +
        </button>
      </div>
    </div>
  );
}
