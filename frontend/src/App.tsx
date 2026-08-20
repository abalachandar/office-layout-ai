import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { GeneratedLayout, LayoutPreferences, LayoutResponse } from './types';
import Header, { type NavTarget } from './components/Header';
import Hero from './components/Hero';
import UploadPanel from './components/UploadPanel';
import PreferencesPanel from './components/PreferencesPanel';
import LayoutGallery from './components/LayoutGallery';
import LayoutDetail from './components/LayoutDetail';
import MEPReport from './components/MEPReport';
import Footer from './components/Footer';
import {
  uploadDXF,
  generateDemo,
  checkBackend,
  describeApiError,
  BACKEND_DOWN_MESSAGE,
} from './utils/api';

const DEFAULT_PREFS: LayoutPreferences = {
  headcount: 50,
  meeting_rooms: 3,
  has_pantry: true,
  has_reception: true,
  has_phone_booths: true,
  phone_booth_count: 2,
  has_wellness_room: false,
  has_server_room: true,
  has_collaboration_zones: true,
  executive_cabins: 2,
  open_desk_ratio: 0.7,
  design_style: 'modern',
  density: 'standard',
  layout_count: 3,
};

type AppView = 'home' | 'configure' | 'gallery' | 'detail' | 'mep';

export default function App() {
  const [view, setView] = useState<AppView>('home');
  const [file, setFile] = useState<File | null>(null);
  const [prefs, setPrefs] = useState<LayoutPreferences>(DEFAULT_PREFS);
  const [response, setResponse] = useState<LayoutResponse | null>(null);
  const [selectedLayout, setSelectedLayout] = useState<GeneratedLayout | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backendUp, setBackendUp] = useState<boolean | null>(null);

  // Probe the API on load. Without this, a stopped backend just makes every
  // button fail with an opaque 500.
  const probeBackend = useCallback(async () => {
    setBackendUp(await checkBackend());
  }, []);

  useEffect(() => {
    void probeBackend();
  }, [probeBackend]);

  const handleFileSelect = (f: File) => {
    setFile(f);
    setView('configure');
    setError(null);
  };

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      let data: LayoutResponse;
      if (file) {
        data = await uploadDXF(file, prefs);
      } else {
        data = await generateDemo(40, 25, prefs);
      }
      setResponse(data);
      setView('gallery');
    } catch (err: unknown) {
      // Re-probe before choosing wording: a dead backend and a genuine server
      // error both arrive as a 500 through the dev proxy, and only the probe
      // can tell them apart.
      const up = await checkBackend();
      setBackendUp(up);
      setError(up ? describeApiError(err) : BACKEND_DOWN_MESSAGE);
    } finally {
      setLoading(false);
    }
  };

  const handleDemoGenerate = async () => {
    setFile(null);
    setView('configure');
    setError(null);
  };

  const handleSelectLayout = (layout: GeneratedLayout) => {
    setSelectedLayout(layout);
    setView('detail');
  };

  const handleBack = () => {
    if (view === 'detail' || view === 'mep') setView('gallery');
    else if (view === 'gallery') setView('configure');
    else if (view === 'configure') setView('home');
    else setView('home');
  };

  const handleNavigate = (target: NavTarget) => {
    if (target === 'upload') {
      // Back to the upload screen, clearing any previously chosen file so the
      // picker starts fresh.
      setFile(null);
      setSelectedLayout(null);
      setError(null);
      setView('home');
      return;
    }
    if (!response) return;
    if (target === '3d') {
      setView(selectedLayout ? 'detail' : 'gallery');
    } else if (target === 'mep') {
      setView('mep');
    }
  };

  const handleReset = () => {
    setView('home');
    setFile(null);
    setPrefs(DEFAULT_PREFS);
    setResponse(null);
    setSelectedLayout(null);
    setError(null);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        onReset={handleReset}
        showBack={view !== 'home'}
        onBack={handleBack}
        onNavigate={handleNavigate}
        hasResults={response !== null}
      />

      {backendUp === false && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-3">
          <div className="max-w-7xl mx-auto flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-amber-900">
                Backend not running — nothing will generate until it is
              </p>
              <p className="mt-1 text-sm text-amber-800">
                Start it in a second terminal:
              </p>
              <code className="mt-1.5 block text-xs bg-amber-100 text-amber-900 rounded px-2 py-1.5 overflow-x-auto">
                cd backend &amp;&amp; source venv/bin/activate &amp;&amp; uvicorn app.main:app --port 8000
              </code>
            </div>
            <button
              onClick={() => void probeBackend()}
              className="flex-shrink-0 px-3 py-1.5 rounded-lg text-sm font-medium bg-amber-600 text-white hover:bg-amber-700 transition-colors"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {view === 'home' && (
          <>
            <Hero onGetStarted={() => setView('configure')} />
            <UploadPanel onFileSelect={handleFileSelect} onDemo={handleDemoGenerate} />
          </>
        )}

        {view === 'configure' && (
          <PreferencesPanel
            prefs={prefs}
            onChange={setPrefs}
            onGenerate={handleGenerate}
            loading={loading}
            error={error}
            fileName={file?.name}
          />
        )}

        {view === 'gallery' && response && (
          <LayoutGallery
            layouts={response.layouts}
            onSelect={handleSelectLayout}
            onViewMep={() => setView('mep')}
            projectId={response.project_id}
            floorPlan={response.floor_plan}
            fileName={file?.name}
          />
        )}

        {view === 'detail' && selectedLayout && (
          <LayoutDetail layout={selectedLayout} onBack={handleBack} />
        )}

        {view === 'mep' && response && (
          <MEPReport
            mep={response.mep_analysis}
            projectId={response.project_id}
            onBack={handleBack}
          />
        )}
      </main>

      <Footer />
    </div>
  );
}
