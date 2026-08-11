import { useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { Upload, FileType, Play } from 'lucide-react';

interface Props {
  onFileSelect: (file: File) => void;
  onDemo: () => void;
}

export default function UploadPanel({ onFileSelect, onDemo }: Props) {
  const onDrop = useCallback(
    (accepted: File[]) => {
      if (accepted.length > 0) onFileSelect(accepted[0]);
    },
    [onFileSelect],
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'application/dxf': ['.dxf'], 'application/octet-stream': ['.dxf'] },
    maxFiles: 1,
    multiple: false,
  });

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div className="text-center mb-10">
        <h2 className="text-3xl font-bold text-gray-900">Upload Your Floor Plan</h2>
        <p className="mt-2 text-gray-500">
          Drop a DXF file to get started, or try a demo layout.
        </p>
      </div>

      <div
        {...getRootProps()}
        className={`
          relative rounded-2xl border-2 border-dashed p-12 text-center cursor-pointer transition-all
          ${isDragActive
            ? 'border-primary-400 bg-primary-50 scale-[1.02]'
            : 'border-gray-300 bg-white hover:border-primary-300 hover:bg-gray-50'}
        `}
      >
        <input {...getInputProps()} />
        <div className="mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-primary-100 to-purple-100 flex items-center justify-center mb-6">
          <Upload className="w-8 h-8 text-primary-600" />
        </div>
        <p className="text-lg font-semibold text-gray-800">
          {isDragActive ? 'Drop your DXF file here…' : 'Drag & drop your DXF file'}
        </p>
        <p className="mt-2 text-sm text-gray-400">
          AutoCAD DXF format (.dxf) — architectural floor plans with MEP layers
        </p>
        <div className="mt-4 inline-flex items-center gap-2 text-sm text-primary-600 font-medium">
          <FileType className="w-4 h-4" />
          Browse files
        </div>
      </div>

      <div className="flex items-center gap-4 mt-8">
        <div className="flex-1 h-px bg-gray-200" />
        <span className="text-sm text-gray-400 font-medium">or</span>
        <div className="flex-1 h-px bg-gray-200" />
      </div>

      <div className="mt-8 text-center">
        <button
          onClick={onDemo}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gray-900 text-white font-semibold hover:bg-gray-800 shadow-lg hover:shadow-xl transition-all"
        >
          <Play className="w-4 h-4" />
          Generate Demo Layout
        </button>
        <p className="mt-3 text-xs text-gray-400">
          Uses a 40m × 25m rectangular floor plan with standard features
        </p>
      </div>
    </section>
  );
}
