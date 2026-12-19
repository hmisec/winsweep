import { useState } from 'react';
import { Copy, Check, Download, TerminalSquare } from 'lucide-react';
import type { LanguageCode, DriverItem } from '../../types/app';
import { CPP_ENGINE_FILES, generateRemovalScript } from '../../data/cppEngine';
import { t } from '../../data/i18n';
import { downloadTextFile } from '../../utils/export';

interface CppEngineViewProps {
  language: LanguageCode;
  drivers: DriverItem[];
  autoRestoreBeforeDelete: boolean;
}

export function CppEngineView({
  language,
  drivers,
  autoRestoreBeforeDelete,
}: CppEngineViewProps) {
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  const activeFile = CPP_ENGINE_FILES[selectedFileIndex];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleDownloadActive = () => {
    downloadTextFile(activeFile.name, activeFile.content);
  };

  const handleDownloadBundlePs1 = () => {
    const removable = drivers.filter((d) => !d.removed && d.risk !== 'high');
    const script = generateRemovalScript(removable, autoRestoreBeforeDelete);
    downloadTextFile('winsweep-full-cleanup.ps1', script);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Native C++20 Cleaning Engine
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Fast, zero-dependency Windows 11 source using SetupAPI, pnputil fallback, SRSetRestorePointW, and MoveFileExW reboot scrubbing.
          </p>
        </div>

        <button
          onClick={handleDownloadBundlePs1}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold btn-accent whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Download Cleanup .ps1
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="font-semibold text-slate-900 dark:text-slate-100">1. Export Real Drivers</div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            Run <code className="font-mono">pnputil /enum-drivers</code> on your Windows 11 PC and upload the `.txt` file in the Drivers tab.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="font-semibold text-slate-900 dark:text-slate-100">2. Compile with MSVC</div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            Use Visual Studio Build Tools + CMake to build <code className="font-mono">winsweep-engine.exe</code> with admin manifest.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="font-semibold text-slate-900 dark:text-slate-100">3. Safe Execution</div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            Defaults to <code className="font-mono">dry-run</code>. Pass <code className="font-mono">--execute --remove oem42.inf</code> for real zero-leftover removal.
          </p>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto">
            {CPP_ENGINE_FILES.map((file, idx) => (
              <button
                key={file.name}
                onClick={() => setSelectedFileIndex(idx)}
                className={`px-3 py-1.5 rounded-md font-mono text-xs transition-colors whitespace-nowrap shrink-0 ${
                  selectedFileIndex === idx
                    ? 'bg-accent-soft font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {file.name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? t(language, 'copied') : t(language, 'copyCode')}
            </button>
            <button
              onClick={handleDownloadActive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {t(language, 'downloadFile')}
            </button>
          </div>
        </div>

        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <TerminalSquare className="w-3.5 h-3.5 shrink-0" />
          <span>{activeFile.description}</span>
        </div>

        <pre className="p-5 overflow-x-auto text-xs leading-relaxed font-mono bg-slate-950 text-slate-100 max-h-[560px]">
          <code>{activeFile.content}</code>
        </pre>
      </section>
    </div>
  );
}
