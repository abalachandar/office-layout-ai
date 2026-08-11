import { Building2 } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="bg-gray-900 text-gray-400 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div>
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary-500 to-purple-600 flex items-center justify-center">
                <Building2 className="w-4 h-4 text-white" />
              </div>
              <span className="text-white font-bold">Office Layout AI</span>
            </div>
            <p className="text-sm leading-relaxed">
              AI-powered senior interior design architect for generating, iterating,
              and visualising office floor plans from DXF files.
            </p>
          </div>

          <div>
            <h4 className="text-white font-semibold mb-3">Capabilities</h4>
            <ul className="space-y-2 text-sm">
              <li>DXF Floor Plan Parsing</li>
              <li>MEP Architecture Analysis</li>
              <li>AI Layout Generation</li>
              <li>3D Immersive Visualisation</li>
              <li>Cost & Carbon Estimation</li>
            </ul>
          </div>

          <div>
            <h4 className="text-white font-semibold mb-3">Zone Types</h4>
            <ul className="space-y-2 text-sm">
              <li>Work Areas & Standing Desks</li>
              <li>Meeting & Board Rooms</li>
              <li>Pantry & Cafeteria</li>
              <li>Reception & Lobby</li>
              <li>Phone Booths & Wellness Rooms</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-gray-800 text-xs text-center">
          Office Layout AI — Intelligent Interior Design Platform
        </div>
      </div>
    </footer>
  );
}
