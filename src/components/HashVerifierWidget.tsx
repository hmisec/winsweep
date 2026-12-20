import { useState, useMemo, useRef } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Upload,
  FileCheck2,
  RotateCcw,
  Info,
} from 'lucide-react';
import type { LanguageCode } from '../types/app';

interface ParsedSumEntry {
  hash: string;
  fileName: string;
  rawLine: string;
}

const HEX_64_RE = /[0-9a-fA-F]{64}/g;

const POWERSHELL_VERIFY_CMD =
  '(Get-FileHash .\\WinSweep-Driver-Studio-Win64.zip -Algorithm SHA256).Hash';

export function parseSha256Sums(raw: string): ParsedSumEntry[] {
  const entries: ParsedSumEntry[] = [];
  const lines = String(raw || '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/);
    if (match) {
      entries.push({
        hash: match[1].toUpperCase(),
        fileName: match[2].trim(),
        rawLine: trimmed,
      });
      continue;
    }
    const bareHash = trimmed.match(/^([0-9a-fA-F]{64})$/);
    if (bareHash) {
      entries.push({
        hash: bareHash[1].toUpperCase(),
        fileName: 'Expected SHA-256',
        rawLine: trimmed,
      });
    }
  }
  return entries;
}

export function extractUserSha256(raw: string): {
  hash: string | null;
  truncated: boolean;
  invalidLength: number;
} {
  const text = String(raw || '').trim();
  if (!text) return { hash: null, truncated: false, invalidLength: 0 };

  // Detect PowerShell table truncation like "A1B2C3D4..." or "A1B2…9F"
  const truncated =
    /[0-9a-fA-F]{6,}\s*(?:\.{2,}|…)/.test(text) && !HEX_64_RE.test(text);
  HEX_64_RE.lastIndex = 0;

  const fullMatches = text.match(HEX_64_RE);
  if (fullMatches && fullMatches.length > 0) {
    return { hash: fullMatches[0].toUpperCase(), truncated: false, invalidLength: 0 };
  }

  // Fallback: user may have pasted hash with spaces or dashes
  const stripped = text.replace(/[^0-9a-fA-F]/g, '');
  if (stripped.length === 64) {
    return { hash: stripped.toUpperCase(), truncated: false, invalidLength: 0 };
  }

  return { hash: null, truncated, invalidLength: stripped.length };
}

function splitIntoChunks(hash: string): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < hash.length; i += 8) {
    chunks.push(hash.slice(i, i + 8));
  }
  return chunks;
}

interface HashVerifierWidgetProps {
  language: LanguageCode;
}

export function HashVerifierWidget({ language }: HashVerifierWidgetProps) {
  const isTr = language === 'tr';
  const [userInput, setUserInput] = useState('');
  const [sumsInput, setSumsInput] = useState('');
  const [selectedTarget, setSelectedTarget] = useState<string>('auto');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [hashingFile, setHashingFile] = useState(false);
  const [hashedFileName, setHashedFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const sumsFileRef = useRef<HTMLInputElement>(null);
  const binaryFileRef = useRef<HTMLInputElement>(null);

  const sumEntries = useMemo(() => parseSha256Sums(sumsInput), [sumsInput]);
  const extracted = useMemo(() => extractUserSha256(userInput), [userInput]);

  const verification = useMemo(() => {
    if (!extracted.hash || sumEntries.length === 0) {
      return {
        status: 'idle' as const,
        matchedEntry: null as ParsedSumEntry | null,
        compareTarget: null as ParsedSumEntry | null,
        wrongLineMatch: false,
      };
    }

    const matchedEntry = sumEntries.find((e) => e.hash === extracted.hash) || null;
    const explicitTarget =
      selectedTarget !== 'auto'
        ? sumEntries.find((e) => e.fileName === selectedTarget) || null
        : null;

    if (explicitTarget && explicitTarget.hash === extracted.hash) {
      return {
        status: 'match' as const,
        matchedEntry: explicitTarget,
        compareTarget: explicitTarget,
        wrongLineMatch: false,
      };
    }

    if (explicitTarget && matchedEntry && matchedEntry.fileName !== explicitTarget.fileName) {
      return {
        status: 'wrong_line' as const,
        matchedEntry,
        compareTarget: explicitTarget,
        wrongLineMatch: true,
      };
    }

    if (matchedEntry) {
      return {
        status: 'match' as const,
        matchedEntry,
        compareTarget: matchedEntry,
        wrongLineMatch: false,
      };
    }

    return {
      status: 'mismatch' as const,
      matchedEntry: null,
      compareTarget: explicitTarget || sumEntries[0],
      wrongLineMatch: false,
    };
  }, [extracted.hash, sumEntries, selectedTarget]);

  const handleCopyCmd = async () => {
    try {
      await navigator.clipboard.writeText(POWERSHELL_VERIFY_CMD);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  const handleUploadSums = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setSumsInput(String(reader.result || ''));
      setSelectedTarget('auto');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleHashLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFileError(null);
    if (file.size > 512 * 1024 * 1024) {
      setFileError(
        isTr
          ? '512 MB üzerindeki dosyalar için PowerShell komutunu kullanın.'
          : 'For files larger than 512 MB, please use the PowerShell command.'
      );
      return;
    }

    if (typeof crypto === 'undefined' || !crypto.subtle) {
      setFileError(
        isTr
          ? 'Tarayıcınız yerel SHA-256 hesaplamasını desteklemiyor.'
          : 'Local Web Crypto SHA-256 is unavailable in this browser context.'
      );
      return;
    }

    setHashingFile(true);
    try {
      const buffer = await file.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
      setUserInput(hex);
      setHashedFileName(file.name);
      // Automatically select matching filename in SHA256SUMS.txt if present
      const exactName = sumEntries.find(
        (entry) => entry.fileName.toLowerCase() === file.name.toLowerCase()
      );
      if (exactName) setSelectedTarget(exactName.fileName);
    } catch {
      setFileError(
        isTr ? 'Dosya okunamadı. PowerShell çıktısını yapıştırın.' : 'Could not read file. Please paste PowerShell output instead.'
      );
    } finally {
      setHashingFile(false);
    }
  };

  const handleClear = () => {
    setUserInput('');
    setSumsInput('');
    setSelectedTarget('auto');
    setHashedFileName(null);
    setFileError(null);
  };

  const userChunks = extracted.hash ? splitIntoChunks(extracted.hash) : [];
  const targetChunks = verification.compareTarget
    ? splitIntoChunks(verification.compareTarget.hash)
    : [];

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden theme-card">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-accent-soft flex items-center justify-center shrink-0 mt-0.5">
            <FileCheck2 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isTr
                ? 'SHA-256 Dosya Bütünlük Doğrulayıcı'
                : 'SHA-256 Integrity Verifier'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {isTr
                ? 'PowerShell çıktınızı veya yerel dosyayı SHA256SUMS.txt ile anında karşılaştırın; tüm kontroller yalnızca cihazınızda yapılır.'
                : 'Paste your PowerShell hash output or pick a local file to compare instantly against SHA256SUMS.txt — 100% local in your browser.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyCmd}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {copiedCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedCmd
              ? isTr
                ? 'Komut Kopyalandı'
                : 'Copied'
              : isTr
              ? 'PowerShell Komutu'
              : 'Copy PowerShell Cmd'}
          </button>

          {(userInput || sumsInput) && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {isTr ? 'Temizle' : 'Clear'}
            </button>
          )}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Two-column input area */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Left: User PowerShell hash / local file */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="ws-user-hash"
                className="text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                {isTr
                  ? '1. PowerShell Hash Çıktınız'
                  : '1. Your PowerShell Hash Output'}
              </label>
              <div>
                <input
                  ref={binaryFileRef}
                  type="file"
                  accept=".zip,.exe"
                  className="hidden"
                  onChange={handleHashLocalFile}
                />
                <button
                  type="button"
                  onClick={() => binaryFileRef.current?.click()}
                  disabled={hashingFile}
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline disabled:opacity-50"
                >
                  <Upload className="w-3 h-3" />
                  {hashingFile
                    ? isTr
                      ? 'Hesaplanıyor...'
                      : 'Hashing...'
                    : isTr
                    ? '.zip / .exe Seç'
                    : 'Hash Local File'}
                </button>
              </div>
            </div>

            <textarea
              id="ws-user-hash"
              rows={4}
              value={userInput}
              onChange={(e) => {
                setUserInput(e.target.value);
                setHashedFileName(null);
                setFileError(null);
              }}
              placeholder={
                isTr
                  ? 'Düz 64 haneli hash kodunu veya Get-FileHash tablo çıktısının tamamını yapıştırın...'
                  : 'Paste a 64-character SHA-256 hash or full Get-FileHash PowerShell output...'
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 px-3 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-accent resize-y"
            />

            {fileError && (
              <p className="text-[11px] text-red-600 dark:text-red-400">{fileError}</p>
            )}
            {hashedFileName && (
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono truncate">
                {isTr ? 'Yerel hesaplandı: ' : 'Computed locally: '}
                {hashedFileName}
              </p>
            )}
            {extracted.truncated && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-2.5 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  {isTr
                    ? 'PowerShell çıktısı "..." ile kısaltılmış görünüyor. Tam 64 karakteri almak için üstteki "PowerShell Komutu" butonunu kopyalayıp çalıştırın.'
                    : 'This PowerShell output looks truncated with "...". Click "Copy PowerShell Cmd" above to output all 64 characters.'}
                </span>
              </div>
            )}
            {!extracted.truncated && userInput.trim() && !extracted.hash && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
                {isTr
                  ? `Geçerli bir 64 karakterlik SHA-256 bulunamadı (${extracted.invalidLength} hex karakter algılandı).`
                  : `No valid 64-character SHA-256 hash detected (${extracted.invalidLength} hex characters found).`}
              </p>
            )}
          </div>

          {/* Right: SHA256SUMS.txt content */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="ws-sums-txt"
                className="text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                {isTr ? '2. SHA256SUMS.txt İçeriği' : '2. SHA256SUMS.txt Content'}
              </label>
              <div>
                <input
                  ref={sumsFileRef}
                  type="file"
                  accept=".txt,.sha256"
                  className="hidden"
                  onChange={handleUploadSums}
                />
                <button
                  type="button"
                  onClick={() => sumsFileRef.current?.click()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <Upload className="w-3 h-3" />
                  {isTr ? 'Dosya Yükle' : 'Upload .txt'}
                </button>
              </div>
            </div>

            <textarea
              id="ws-sums-txt"
              rows={4}
              value={sumsInput}
              onChange={(e) => {
                setSumsInput(e.target.value);
                setSelectedTarget('auto');
              }}
              placeholder={
                isTr
                  ? 'SHA256SUMS.txt içeriğini tamamen yapıştırın (hem Setup.exe hem Win64.zip satırları olabilir)...'
                  : 'Paste the full SHA256SUMS.txt file (both Setup.exe and Win64.zip lines supported)...'
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 px-3 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-accent resize-y"
            />

            {sumEntries.length > 1 && (
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-500 dark:text-slate-400">
                  {isTr
                    ? `${sumEntries.length} satır algılandı`
                    : `${sumEntries.length} entries detected`}
                </span>
                <select
                  value={selectedTarget}
                  onChange={(e) => setSelectedTarget(e.target.value)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200"
                >
                  <option value="auto">
                    {isTr ? 'Otomatik eşleştir (tüm satırlar)' : 'Auto-match all lines'}
                  </option>
                  {sumEntries.map((entry) => (
                    <option key={entry.fileName + entry.hash} value={entry.fileName}>
                      {entry.fileName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Visual match result banner */}
        {verification.status === 'match' && verification.matchedEntry && (
          <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/35 p-4 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-1">
              <div className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                {isTr
                  ? 'Birebir Eşleşti — Dosya Doğrulandı'
                  : 'Exact Match — File Integrity Verified'}
              </div>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                {isTr
                  ? `Girdiğiniz 64 karakterlik SHA-256 özeti `
                  : `Your 64-character SHA-256 hash matches `}
                <span className="font-mono font-semibold">{verification.matchedEntry.fileName}</span>
                {isTr
                  ? ' satırıyla tamamen aynı. Dosya GitHub Actions çıktısıyla birebir uyuşuyor.'
                  : ' exactly. The file is unmodified from the build output.'}
              </p>
            </div>
          </div>
        )}

        {verification.status === 'wrong_line' && verification.matchedEntry && verification.compareTarget && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-1">
              <div className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                {isTr
                  ? 'Farklı Satırla Eşleşti (Dosya Sağlam!)'
                  : 'Matched a Different Line (File Is Valid)'}
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                {isTr ? 'Seçtiğiniz ' : 'You compared against '}
                <span className="font-mono font-semibold">{verification.compareTarget.fileName}</span>
                {isTr ? ', ancak girdiğiniz kod aslında ' : ', but your hash actually matches '}
                <span className="font-mono font-semibold">{verification.matchedEntry.fileName}</span>
                {isTr
                  ? ' ile birebir eşleşiyor. Karşılaştırdığınız satır farklı olduğu için başta farklı görünmüş olabilir.'
                  : ' exactly. This usually happens when comparing a .zip hash to an .exe line.'}
              </p>
            </div>
          </div>
        )}

        {verification.status === 'mismatch' && verification.compareTarget && extracted.hash && (
          <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/35 p-4 space-y-3">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-1">
                <div className="text-sm font-semibold text-red-900 dark:text-red-200">
                  {isTr
                    ? 'Eşleşmedi — Dosyayı Çalıştırmayın'
                    : 'Mismatch Detected — Do Not Run This File'}
                </div>
                <p className="text-xs text-red-800 dark:text-red-300 leading-relaxed">
                  {isTr
                    ? 'Bu hash SHA256SUMS.txt içindeki hiçbir satırla eşleşmedi. İndirmenin yarıda kalmadığından, dış GitHub ZIP paketini değil içindeki dosyayı ölçtüğünüzden ve aynı Actions çalışmasının SHA256SUMS.txt dosyasını kullandığınızdan emin olun.'
                    : 'This hash did not match any entry in SHA256SUMS.txt. Make sure you extracted the outer GitHub artifact zip, used SHA256SUMS.txt from the exact same build run, and re-download if the mismatch persists.'}
                </p>
              </div>
            </div>

            {/* 8-chunk visual diff comparison */}
            <div className="rounded-lg border border-red-200 dark:border-red-900/70 bg-white/80 dark:bg-slate-950/70 p-3 space-y-2 text-[11px] font-mono">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-20 text-slate-500 dark:text-slate-400 shrink-0">
                  {isTr ? 'Beklenen:' : 'Expected:'}
                </span>
                {targetChunks.map((chunk, idx) => {
                  const same = userChunks[idx] === chunk;
                  return (
                    <span
                      key={`exp-${idx}`}
                      className={`px-1.5 py-0.5 rounded ${
                        same
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {chunk}
                    </span>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-20 text-slate-500 dark:text-slate-400 shrink-0">
                  {isTr ? 'Çıkan:' : 'Actual:'}
                </span>
                {userChunks.map((chunk, idx) => {
                  const same = targetChunks[idx] === chunk;
                  return (
                    <span
                      key={`usr-${idx}`}
                      className={`px-1.5 py-0.5 rounded ${
                        same
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 font-semibold'
                      }`}
                    >
                      {chunk}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Parsed SHA256SUMS.txt checklist */}
        {sumEntries.length > 0 && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/70 overflow-hidden">
            {sumEntries.map((entry) => {
              const isMatch = extracted.hash === entry.hash;
              return (
                <div
                  key={entry.fileName + entry.hash}
                  className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                    isMatch
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/25'
                      : 'bg-slate-50/40 dark:bg-slate-950/30'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {entry.fileName}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {entry.hash}
                    </div>
                  </div>
                  <div className="shrink-0 flex items-center gap-1.5 font-medium">
                    {!extracted.hash ? (
                      <span className="text-slate-400 text-[11px]">
                        {isTr ? 'Bekleniyor' : 'Waiting'}
                      </span>
                    ) : isMatch ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" />
                        {isTr ? 'Eşleşti' : 'Match'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-400 dark:text-slate-500">
                        <XCircle className="w-3.5 h-3.5" />
                        {isTr ? 'Farklı' : 'No match'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Calm trust note */}
        <div className="rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
          <Info className="w-3.5 h-3.5 text-accent shrink-0 mt-0.5" />
          <span>
            {isTr
              ? 'Güven Notu: PowerShell’in düz Get-FileHash tablosu uzun kodları "..." ile keser ve SHA256SUMS.txt hem Setup.exe hem Win64.zip için iki farklı satır içerir. Görsel farkların çoğu bu yüzdendir; ancak taze indirmeden sonra gerçek bir uyuşmazlık sürerse dosyayı çalıştırmayıp yeniden indirin.'
              : 'Trust Note: PowerShell’s default Get-FileHash table truncates long hashes with "...", and SHA256SUMS.txt lists separate hashes for Setup.exe and Win64.zip. Most apparent mismatches come from those two issues — if a real mismatch remains after a fresh download, do not run the file.'}
          </span>
        </div>
      </div>
    </section>
  );
}
