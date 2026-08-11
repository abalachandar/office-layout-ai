import { useState } from 'react';
import type { GeneratedLayout, LayoutPreferences, LayoutResponse } from './types';
import Header from './components/Header';
import Hero from './components/Hero';
import UploadPanel from './components/UploadPanel';
import PreferencesPanel from './components/PreferencesPanel';
import LayoutGallery from './components/LayoutGallery';
import LayoutDetail from './components/LayoutDetail';
import MEPReport from './components/MEPReport';
import Footer from './components/Footer';
import { uploadDXF, generateDemo } from './utils/api';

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
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      if (Array.isArray(detail)) {
        setError(detail.map((item: { msg?: string }) => item.msg).filter(Boolean).join('; ') || 'Upload failed');
      } else if (typeof detail === 'string') {
        setError(detail);
      } else {
        setError(err.message || 'Generation failed');
      }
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
      <Header onReset={handleReset} showBack={view !== 'home'} onBack={handleBack} />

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
