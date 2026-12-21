import { useState, useMemo, useRef } from 'react';
import {
  Search,
  Trash2,
  Download,
  Upload,
  ShieldCheck,
  RefreshCw,
  Copy,
  Check,
  FileKey2,
  AlertTriangle,
  CheckCircle2,
  Info,
  RotateCcw,
} from 'lucide-react';
import type { LanguageCode, RegistryBackupEntry, RegistryKeyItem, RegistryKeyType } from '../../types/app';
import {
  POWERSHELL_REGISTRY_EXPORT_CMD,
  generateRegistryRemovalReg,
  generateRegistryBackupAndRemovePs1,
} from '../../utils/systemScanner';
import { downloadTextFile } from '../../utils/export';

interface RegistryCleanerViewProps {
  language: LanguageCode;
  registryKeys: RegistryKeyItem[];
  backups: RegistryBackupEntry[];
  selectedIds: string[];
  isNativeDesktop: boolean;
  isScanning: boolean;
  onScanRegistry: () => void;
  onCancelScan?: () => void;
  onRefreshBackups: () => void;
  onRequestRestore: (backup: RegistryBackupEntry) => void;
  onImportRegistry: (rawText: string) => void;
  onToggleSelect: (id: string) => void;
  onSelectAll: (ids: string[]) => void;
  onRequestRemove: (ids: string[]) => void;
}

const KEY_TYPE_FILTERS: Array<'all' | RegistryKeyType> = [
  'all',
  'CLSID',
  'COM',
  'Interface',
  'TypeLib',
  'AppID',
];

export function RegistryCleanerView({
  language,
  registryKeys,
  backups,
  selectedIds,
  isNativeDesktop,
  isScanning,
  onScanRegistry,
  onCancelScan,
  onRefreshBackups,
  onRequestRestore,
  onImportRegistry,
  onToggleSelect,
  onSelectAll,
  onRequestRemove,
}: RegistryCleanerViewProps) {
  const isTr = language === 'tr';
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | RegistryKeyType>('all');
  const [archFilter, setArchFilter] = useState<'all' | '64-bit' | '32-bit'>('all');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const activeKeys = useMemo(() => registryKeys.filter((k) => !k.removed), [registryKeys]);
  const removedCount = useMemo(() => registryKeys.filter((k) => k.removed).length, [registryKeys]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeKeys.filter((k) => {
      if (typeFilter !== 'all' && k.keyType !== typeFilter) return false;
      if (archFilter !== 'all' && k.architecture !== archFilter) return false;
      if (!q) return true;
      return (
        k.keyPath.toLowerCase().includes(q) ||
        k.clsid.toLowerCase().includes(q) ||
        k.displayName.toLowerCase().includes(q) ||
        k.provider.toLowerCase().includes(q) ||
        k.missingTarget.toLowerCase().includes(q)
      );
    });
  }, [activeKeys, search, typeFilter, archFilter]);

  const selectedKeys = useMemo(
    () => activeKeys.filter((k) => selectedIds.includes(k.id)),
    [activeKeys, selectedIds]
  );

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((k) => selectedIds.includes(k.id));

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(POWERSHELL_REGISTRY_EXPORT_CMD);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Clipboard unavailable in restricted iframe
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onImportRegistry(String(reader.result || ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportReg = () => {
    const targets = selectedKeys.length > 0 ? selectedKeys : filtered;
    if (targets.length === 0) return;
    downloadTextFile(
      'winsweep-remove-orphaned-com.reg',
      generateRegistryRemovalReg(targets),
      'text/plain'
    );
  };

  const handleExportPs1 = () => {
    const targets = selectedKeys.length > 0 ? selectedKeys : filtered;
    if (targets.length === 0) return;
    downloadTextFile(
      'winsweep-backup-and-clean-registry.ps1',
      generateRegistryBackupAndRemovePs1(targets),
      'text/plain'
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {isTr ? 'Kayıt Defteri Temizleyici (CLSID / COM)' : 'Registry Cleaner (CLSID / COM)'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
            {isTr
              ? 'Kaldırılmış sürücülerden kalan yetim CLSID, COM, TypeLib ve AppID kayıt defteri anahtarlarını tarar; silmeden önce otomatik .reg yedeği alarak güvenli biçimde kaldırır.'
              : 'Scans orphaned CLSID, COM, TypeLib, and AppID registry keys left behind by uninstalled drivers and backs them up to .reg before removal.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileRef}
            type="file"
            accept=".json,.reg,.txt"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {isTr ? 'Rapor / .reg Yükle' : 'Import JSON / .reg'}
          </button>

          {isScanning && onCancelScan && (
            <button
              onClick={onCancelScan}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-red-200 dark:border-red-900/70 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
            >
              {isTr ? 'Taramayı İptal Et' : 'Cancel Scan'}
            </button>
          )}

          <button
            onClick={onScanRegistry}
            disabled={isScanning}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold btn-accent transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            {isScanning
              ? isTr
                ? 'Taranıyor...'
                : 'Scanning...'
              : isTr
              ? 'CLSID / COM Tara'
              : 'Scan CLSID / COM'}
          </button>
        </div>
      </div>

      {/* Safety summary strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 theme-card">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isTr ? 'Bulunan Yetim Anahtar' : 'Orphaned Keys Found'}
          </div>
          <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {activeKeys.length}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isTr
              ? 'Eksik DLL/EXE hedefine işaret eden kayıtlar'
              : 'Entries pointing to missing driver binaries'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 theme-card">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isTr ? 'Güvenli Kapsam Kilidi' : 'Strict Safety Allowlist'}
          </div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1.5 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            CLSID · COM · TypeLib · AppID
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isTr
              ? 'Yalnızca doğrulanmış GUID anahtarları ve otomatik .reg yedekleme'
              : 'Only validated GUID paths with automatic .reg backup before deletion'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 theme-card">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isTr ? 'Temizlenen Anahtar' : 'Keys Removed'}
          </div>
          <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {removedCount}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isTr
              ? 'Tüm işlemler Aktivite Günlüğü’ne kaydedilir'
              : 'Every removal is logged in Activity Log'}
          </div>
        </div>
      </div>

      {/* Browser PowerShell guide when not inside native Windows desktop exe */}
      {!isNativeDesktop && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 theme-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" />
              <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {isTr ? 'Gerçek Windows 11 Kayıt Defteri Taraması: ' : 'Real Windows 11 Registry Scan: '}
                </span>
                {isTr
                  ? 'Tarayıcı güvenlik gereği Windows Kayıt Defteri’ne doğrudan erişemez. Masaüstü .exe sürümünde tarama otomatik çalışır veya aşağıdaki salt okunur PowerShell komutunu çalıştırıp oluşan winsweep-registry.json dosyasını yukarıdan içe aktarabilirsiniz.'
                  : 'Browsers cannot read the Windows Registry directly. Run the Windows 11 desktop .exe for live scanning, or run this read-only PowerShell command and import Desktop\\winsweep-registry.json above.'}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setShowGuide((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {showGuide
                  ? isTr
                    ? 'Komutu Gizle'
                    : 'Hide Command'
                  : isTr
                  ? 'Komutu Göster'
                  : 'Show Command'}
              </button>
              <button
                onClick={handleCopyCommand}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-accent-soft hover:opacity-90"
              >
                {copiedCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCmd ? (isTr ? 'Kopyalandı' : 'Copied') : isTr ? 'PowerShell Kopyala' : 'Copy PowerShell'}
              </button>
            </div>
          </div>
          {showGuide && (
            <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-56 leading-relaxed">
              {POWERSHELL_REGISTRY_EXPORT_CMD}
            </pre>
          )}
        </section>
      )}

      {/* Filters & Bulk Actions */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden theme-card">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  isTr
                    ? 'CLSID, üretici, dosya yolu veya ad ara...'
                    : 'Search CLSID, vendor, missing DLL, or key path...'
                }
                className="w-full ps-9 pe-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-accent"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={archFilter}
                onChange={(e) => setArchFilter(e.target.value as 'all' | '64-bit' | '32-bit')}
                className="px-2.5 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-slate-700 dark:text-slate-200"
              >
                <option value="all">{isTr ? 'Tüm Mimariler' : 'All Architectures'}</option>
                <option value="64-bit">64-bit (HKLM)</option>
                <option value="32-bit">32-bit (WOW6432Node)</option>
              </select>

              <button
                onClick={handleExportPs1}
                disabled={filtered.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {isTr ? 'Yedekli .ps1 İndir' : 'Export Backup .ps1'}
              </button>

              <button
                onClick={handleExportReg}
                disabled={filtered.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
              >
                <FileKey2 className="w-3.5 h-3.5" />
                {isTr ? '.reg İndir' : 'Export .reg'}
              </button>

              <button
                onClick={() => onRequestRemove(selectedKeys.map((k) => k.id))}
                disabled={selectedKeys.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold btn-accent disabled:opacity-40 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {isTr
                  ? `Seçilenleri Güvenle Sil (${selectedKeys.length})`
                  : `Remove Selected (${selectedKeys.length})`}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {KEY_TYPE_FILTERS.map((kind) => {
                const active = typeFilter === kind;
                return (
                  <button
                    key={kind}
                    onClick={() => setTypeFilter(kind)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      active
                        ? 'bg-accent-soft font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {kind === 'all' ? (isTr ? 'Tümü' : 'All') : kind}
                  </button>
                );
              })}
            </div>

            {filtered.length > 0 && (
              <button
                onClick={() =>
                  onSelectAll(allVisibleSelected ? [] : filtered.map((k) => k.id))
                }
                className="text-xs font-medium text-accent hover:underline"
              >
                {allVisibleSelected
                  ? isTr
                    ? 'Seçimi Temizle'
                    : 'Clear Selection'
                  : isTr
                  ? `Görünenlerin Tümünü Seç (${filtered.length})`
                  : `Select All Visible (${filtered.length})`}
              </button>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-accent-soft flex items-center justify-center mx-auto">
              <FileKey2 className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {activeKeys.length === 0
                ? isTr
                  ? 'Henüz taranmış yetim CLSID/COM kaydı yok'
                  : 'No orphaned CLSID/COM keys loaded yet'
                : isTr
                ? 'Filtreyle eşleşen kayıt bulunamadı'
                : 'No registry keys match the current filters'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              {activeKeys.length === 0
                ? isTr
                  ? 'Windows 11 üzerinde sahte/örnek veri gösterilmez. Gerçek tarama için "CLSID / COM Tara" butonunu masaüstü .exe içinde çalıştırın veya PowerShell çıktısını (winsweep-registry.json / .reg) içe aktarın.'
                  : 'No mock registry data is shown. Run "Scan CLSID / COM" inside the Windows 11 desktop .exe or import your real winsweep-registry.json / .reg file.'
                : isTr
                ? 'Arama kutusunu temizleyerek veya tür filtresini "Tümü" yaparak diğer anahtarları görebilirsiniz.'
                : 'Clear your search query or switch the type filter back to All.'}
            </p>
            {activeKeys.length === 0 && removedCount > 0 && (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 pt-1">
                <CheckCircle2 className="w-4 h-4" />
                {isTr
                  ? `${removedCount} kayıt başarıyla temizlendi`
                  : `${removedCount} key(s) securely cleaned`}
              </div>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {filtered.map((item) => {
              const checked = selectedIds.includes(item.id);
              return (
                <label
                  key={item.id}
                  className={`px-5 py-4 flex items-start justify-between gap-4 cursor-pointer transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                    checked ? 'bg-accent-soft/35' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleSelect(item.id)}
                      className="mt-1 rounded border-slate-300 dark:border-slate-600"
                    />
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.displayName}
                        </span>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-accent-soft">
                          {item.keyType}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {item.architecture}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          · {item.provider}
                        </span>
                        {item.risk === 'medium' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                            <AlertTriangle className="w-3 h-3" />
                            {isTr ? 'İnceleyin' : 'Review'}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 break-all">
                        {item.keyPath}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 break-all">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {isTr ? 'Eksik Hedef: ' : 'Missing Target: '}
                        </span>
                        <span className="font-mono">{item.missingTarget}</span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{item.reason}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      onRequestRemove([item.id]);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-red-400 hover:text-red-600 dark:hover:text-red-400 transition-colors shrink-0"
                  >
                    {isTr ? 'Sil' : 'Remove'}
                  </button>
                </label>
              );
            })}
          </div>
        )}
      </section>

      {/* .reg Backup & Restore Panel */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 theme-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-accent" />
              {isTr ? 'Kayıt Defteri Yedeklerinden Geri Yükle (.reg)' : 'Restore from Registry Backups (.reg)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isNativeDesktop
                ? isTr
                  ? 'Masaüstünüzdeki WinSweep-RegBackup-* klasörlerinde doğrulanmış .reg yedekleri listelenir.'
                  : 'Lists verified .reg backups saved inside your Desktop WinSweep-RegBackup-* folders.'
                : isTr
                ? 'Silme öncesi alınan .reg yedek dosyalarına Windows üzerinde çift tıklayarak veya Kayıt Defteri Düzenleyicisi (Dosya → Al) ile geri yükleyebilirsiniz.'
                : 'Double-click any saved .reg backup file in Windows Explorer (or use Registry Editor → File → Import) to restore removed keys.'}
            </p>
          </div>
          {isNativeDesktop && (
            <button
              type="button"
              onClick={onRefreshBackups}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {isTr ? 'Yedekleri Yenile' : 'Refresh Backups'}
            </button>
          )}
        </div>

        {isNativeDesktop && (
          backups.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
              {isTr
                ? 'Henüz Masaüstü yedek klasöründe .reg dosyası bulunamadı.'
                : 'No .reg backup files found on your Desktop yet.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
              {backups.slice(0, 12).map((b) => (
                <div
                  key={b.backupFile}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-slate-50/50 dark:bg-slate-950/40"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate">
                      {b.folderName}/{b.fileName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {(b.sizeBytes / 1024).toFixed(1)} KB · {new Date(b.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequestRestore(b)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    {isTr ? 'Geri Yükle' : 'Restore'}
                  </button>
                </div>
              ))}
            </div>
          )
        )}
      </section>
    </div>
  );
}
