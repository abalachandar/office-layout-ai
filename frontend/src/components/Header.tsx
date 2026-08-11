import { Building2, ArrowLeft } from 'lucide-react';

interface Props {
  onReset: () => void;
  showBack: boolean;
  onBack: () => void;
}

export default function Header({ onReset, showBack, onBack }: Props) {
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
        <nav className="hidden sm:flex items-center gap-6 text-sm font-medium text-gray-500">
          <span className="hover:text-gray-900 cursor-default transition-colors">
            DXF Upload
          </span>
          <span className="hover:text-gray-900 cursor-default transition-colors">
            3D Preview
          </span>
          <span className="hover:text-gray-900 cursor-default transition-colors">
            MEP Analysis
          </span>
        </nav>
      </div>
    </header>
  );
}
