import { Building2, ArrowLeft } from 'lucide-react';

export type NavTarget = 'upload' | '3d' | 'mep';

interface Props {
  onReset: () => void;
  showBack: boolean;
  onBack: () => void;
  onNavigate: (target: NavTarget) => void;
  /** 3D preview and MEP analysis need generated results to navigate to. */
  hasResults: boolean;
}

export default function Header({
  onReset,
  showBack,
  onBack,
  onNavigate,
  hasResults,
}: Props) {
  // These were static <span> labels — they looked like navigation but did
  // nothing, so the only route back to the upload screen was the logo.
  const items: { target: NavTarget; label: string; enabled: boolean }[] = [
    { target: 'upload', label: 'DXF Upload', enabled: true },
    { target: '3d', label: '3D Preview', enabled: hasResults },
    { target: 'mep', label: 'MEP Analysis', enabled: hasResults },
  ];

  return (
    <header className="sticky top-0 z-50 glass">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {showBack && (
            <button
              onClick={onBack}
              className="p-2 rounded-lg hover:bg-gray-100 transition-colors mr-1"
            >
              <ArrowLeft className="w-5 h-5 text-gray-600" />
            </button>
          )}
          <button onClick={onReset} className="flex items-center gap-2.5 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary-500 to-purple-600 flex items-center justify-center shadow-md shadow-primary-200 group-hover:shadow-lg transition-shadow">
              <Building2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-gray-900">
                Office Layout
              </span>
              <span className="text-lg font-bold tracking-tight gradient-text ml-1">
                AI
              </span>
            </div>
          </button>
        </div>

        <nav className="hidden sm:flex items-center gap-6 text-sm font-medium">
          {items.map(({ target, label, enabled }) => (
            <button
              key={target}
              onClick={() => enabled && onNavigate(target)}
              disabled={!enabled}
              title={enabled ? undefined : 'Generate a layout first'}
              className={
                enabled
                  ? 'text-gray-500 hover:text-gray-900 transition-colors cursor-pointer'
                  : 'text-gray-300 cursor-not-allowed'
              }
            >
              {label}
            </button>
          ))}
        </nav>
      </div>
    </header>
  );
}
