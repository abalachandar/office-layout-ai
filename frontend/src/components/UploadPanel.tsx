import { useCallback, useRef, useState } from 'react';
import { useDropzone, type FileRejection } from 'react-dropzone';
import { Upload, FileType, Play, AlertCircle } from 'lucide-react';

interface Props {
  onFileSelect: (file: File) => void;
  onDemo: () => void;
}

function hasDxfExtension(file: File): boolean {
  return file.name.toLowerCase().endsWith('.dxf');
}

export default function UploadPanel({ onFileSelect, onDemo }: Props) {
  const [rejection, setRejection] = useState<string | null>(null);
  // Plain file input as a guaranteed fallback. react-dropzone's own trigger
  // depends on browser file-picker behaviour that varies; this one does not.
  const inputRef = useRef<HTMLInputElement>(null);

  const accept = useCallback(
    (file: File) => {
      if (!hasDxfExtension(file)) {
        setRejection(`"${file.name}" is not a .dxf file.`);
        return;
      }
      setRejection(null);
      onFileSelect(file);
    },
    [onFileSelect],
  );

  const onDrop = useCallback(
    (accepted: File[], rejected: FileRejection[]) => {
      if (accepted.length > 0) {
        accept(accepted[0]);
        return;
      }
      // Never fail silently — the previous version dropped rejections on the
      // floor, so an unaccepted file looked exactly like a dead button.
      if (rejected.length > 0) {
        const first = rejected[0];
        // A .dxf rejected only on MIME type is still a .dxf; take it anyway.
        if (hasDxfExtension(first.file)) {
          accept(first.file);
          return;
        }
        setRejection(
          first.errors?.[0]?.message ?? `"${first.file.name}" was rejected.`,
        );
      }
    },
    [accept],
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    // Deliberately no `accept` map: DXF has no reliable MIME type (browsers
    // report application/dxf, image/vnd.dxf, application/octet-stream or
    // nothing at all depending on OS), and filtering on it silently rejected
    // valid files. We validate by extension instead.
    maxFiles: 1,
    multiple: false,
    noClick: true, // the explicit button below owns opening the picker
    noKeyboard: true,
  });

  const handleBrowse = () => {
    setRejection(null);
    inputRef.current?.click();
  };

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
          relative rounded-2xl border-2 border-dashed p-12 text-center transition-all
          ${isDragActive
            ? 'border-primary-400 bg-primary-50 scale-[1.02]'
            : 'border-gray-300 bg-white hover:border-primary-300'}
        `}
      >
        <input {...getInputProps()} />

        {/* Guaranteed-working native picker, independent of dropzone. */}
        <input
          ref={inputRef}
          type="file"
          accept=".dxf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) accept(f);
            e.target.value = ''; // allow re-picking the same file
          }}
        />

        <div className="mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-primary-100 to-purple-100 flex items-center justify-center mb-6">
          <Upload className="w-8 h-8 text-primary-600" />
        </div>
        <p className="text-lg font-semibold text-gray-800">
          {isDragActive ? 'Drop your DXF file here…' : 'Drag & drop your DXF file'}
        </p>
        <p className="mt-2 text-sm text-gray-400">
          AutoCAD DXF format (.dxf) — architectural floor plans with MEP layers
        </p>

        <button
          type="button"
          onClick={handleBrowse}
          className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 text-white font-semibold text-sm hover:bg-primary-700 shadow-md hover:shadow-lg transition-all"
        >
          <FileType className="w-4 h-4" />
          Browse files
        </button>
      </div>

      {rejection && (
        <div className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3">
          <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-800">{rejection}</p>
        </div>
      )}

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
