import { Sparkles, Layers, Zap, Box } from 'lucide-react';

interface Props {
  onGetStarted: () => void;
}

export default function Hero({ onGetStarted }: Props) {
  return (
    <section className="relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-primary-50 via-white to-purple-50" />
      <div className="absolute top-20 left-10 w-72 h-72 bg-primary-200/30 rounded-full blur-3xl" />
      <div className="absolute bottom-10 right-10 w-96 h-96 bg-purple-200/20 rounded-full blur-3xl" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 lg:py-32">
        <div className="text-center max-w-4xl mx-auto">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary-100 text-primary-700 text-sm font-medium mb-8">
            <Sparkles className="w-4 h-4" />
            AI-Powered Interior Design Architect
          </div>

          <h1 className="text-5xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-gray-900 leading-[1.1]">
            Design Office Layouts{' '}
            <span className="gradient-text">in Minutes</span>
          </h1>

          <p className="mt-6 text-xl text-gray-500 max-w-2xl mx-auto leading-relaxed">
            Upload your DXF floor plan, configure preferences, and let our AI architect generate
            multiple 3D office layouts with work areas, meeting rooms, pantry, and more.
          </p>

          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              onClick={onGetStarted}
              className="px-8 py-3.5 rounded-xl bg-gradient-to-r from-primary-600 to-purple-600 text-white font-semibold text-lg shadow-lg shadow-primary-200 hover:shadow-xl hover:shadow-primary-300 hover:-translate-y-0.5 transition-all"
            >
              Get Started
            </button>
            <button
              onClick={onGetStarted}
              className="px-8 py-3.5 rounded-xl bg-white text-gray-700 font-semibold text-lg shadow-md border border-gray-200 hover:border-gray-300 hover:shadow-lg hover:-translate-y-0.5 transition-all"
            >
              Try Demo
            </button>
          </div>
        </div>

        <div className="mt-20 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              icon: Layers,
              title: 'DXF Parsing',
              desc: 'Upload AutoCAD DXF files and auto-detect walls, doors, windows, and columns.',
            },
            {
              icon: Zap,
              title: 'MEP Analysis',
              desc: 'Understand HVAC, electrical, plumbing, and fire safety from your drawings.',
            },
            {
              icon: Sparkles,
              title: 'AI Layouts',
              desc: 'Generate multiple layout variants — open plan, pod clusters, hybrid flex, and more.',
            },
            {
              icon: Box,
              title: '3D Visualisation',
              desc: 'Explore your designs in interactive 3D with furniture, zones, and lighting.',
            },
          ].map((f) => (
            <div
              key={f.title}
              className="glass rounded-2xl p-6 hover:shadow-xl hover:-translate-y-1 transition-all"
            >
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary-100 to-purple-100 flex items-center justify-center mb-4">
                <f.icon className="w-6 h-6 text-primary-600" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900">{f.title}</h3>
              <p className="mt-2 text-sm text-gray-500 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
