# WinSweep Driver Studio

**WinSweep Driver Studio** is an open-source Windows 11 maintenance utility designed to help users safely inspect and clean stale DriverStore packages, orphaned CLSID/COM registry entries left behind by uninstalled drivers, temporary driver caches, and restore point workflows.

> Licensed under the [MIT License](LICENSE).

## Purpose & Features

- **DriverStore Manager**: Enumerates installed third-party driver packages using Windows' official `pnputil.exe`, highlights active/bound and critical device classes, omits `/force` by default, and requires explicit user confirmation before removal.
- **Orphaned CLSID / COM Registry Cleaner**: Scans strictly allowlisted `HKLM` GUID paths (`CLSID`, `Interface`, `TypeLib`, `AppID`), skips core Windows runtime binaries, cross-checks installed driver packages, exports and verifies a `.reg` backup before any deletion (aborting if backup verification fails), and provides in-app backup restore.
- **System Protection & Maintenance Toolkit**: Opens the official Windows 11 System Protection dialog (`SystemPropertiesProtection.exe`), tracks cleanup categories with clear explanations, manages schedules and activity logs, and supports 13 languages and 12 light/dark themes.
- **Optional Web & Desktop Modes**: Runs as a local Windows 11 Electron desktop application or as a Vite/React web interface with manual `.json`/`.reg`/`.txt` import and export.

## Security & Transparency Principles

- **Electron Hardening**: Runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, authorized local-frame IPC sender checks, and blocked external navigation/popups/webviews.
- **No Hidden PowerShell or Arbitrary Commands**: The desktop runtime spawns only explicit `execFile` calls to built-in Windows utilities (`pnputil.exe`, `reg.exe`, `SystemPropertiesProtection.exe`) with strict input validation and zero `powershell.exe` execution.
- **Transparent Packaging**: Built with standard ASAR packaging (`nsis` installer and `zip` folder bundle). No self-extracting `%TEMP%` portable wrapper, obfuscation, or anti-analysis techniques are used.
- **Reproducible CI Builds**: GitHub Actions builds strictly from `bun.lock` with pinned tool versions (`Bun 1.4.5`, `Electron 35.7.5`, `electron-builder 26.18.0`) and generates verified `SHA256SUMS.txt` checksums.

## Build from Source (Local)

### Prerequisites
- [Node.js 22+](https://nodejs.org/)
- [Bun 1.4.5+](https://bun.sh/) (matching `bun.lock`)

### 1. Install Dependencies
```bash
bun install --frozen-lockfile
```

### 2. Run in Development Mode
```bash
bun run dev
```

### 3. Type Check & Build Frontend
```bash
bun run lint
bunx vite build --base=./
```

### 4. Run Automated Tests, Validate Electron Scripts & Package for Windows 11
```bash
npm test
node --check electron/core.cjs
node --check electron/main.cjs
node --check electron/preload.cjs
npx electron-builder --projectDir . --config electron-builder.json --win --x64 --publish never -c.electronVersion=35.7.5
```
Packaged outputs are written to `release/`:
- `WinSweep-Driver-Studio-Win64.zip` *(recommended transparent folder bundle)*
- `WinSweep-Driver-Studio-Setup.exe` *(per-user NSIS installer)*

## Automated GitHub Actions Build

Every push to `main`/`master`, tag `v*`, or manual trigger (`workflow_dispatch`) runs `.github/workflows/build-windows-exe.yml`:

1. Installs dependencies strictly from `bun.lock`.
2. Runs TypeScript verification (`bun run lint`), frontend build (`bunx vite build --base=./`), Electron syntax checks (`core.cjs`, `main.cjs`, `preload.cjs`), and zero-dependency automated tests (`npm test`).
3. Packages `WinSweep-Driver-Studio-Win64.zip` and `WinSweep-Driver-Studio-Setup.exe` using pinned `electron-builder` in an isolated temporary directory (enabling `verifyUpdateCodeSignature=true` automatically when signing secrets are configured).
4. Optionally signs both the unpacked `win-unpacked\WinSweep Driver Studio.exe` (repackaging `WinSweep-Driver-Studio-Win64.zip`) and installer `.exe` outputs with Windows Authenticode, then validates the full certificate chain and timestamp with `signtool verify /pa /all /v` and `Get-AuthenticodeSignature`.
5. Generates and verifies `SHA256SUMS.txt`, creates SLSA build provenance attestations (`actions/attest-build-provenance`), and uploads the **`WinSweep-Driver-Studio-Windows`** workflow artifact.

## Integrity Verification (`SHA256SUMS.txt`)

After downloading **`WinSweep-Driver-Studio-Windows`** from GitHub Actions, verify the checksums before running:

```powershell
Get-FileHash .\WinSweep-Driver-Studio-Win64.zip -Algorithm SHA256
Get-FileHash .\WinSweep-Driver-Studio-Setup.exe -Algorithm SHA256
```

Or using built-in `certutil` in Command Prompt:

```cmd
certutil -hashfile WinSweep-Driver-Studio-Win64.zip SHA256
certutil -hashfile WinSweep-Driver-Studio-Setup.exe SHA256
```

Compare each hash with the corresponding line in `SHA256SUMS.txt`. You can also verify GitHub build provenance with `gh attestation verify .\WinSweep-Driver-Studio-Win64.zip --repo hmisec/winsweep`.

## Code Signing Policy

- Official Authenticode signing is **optional** in GitHub Actions and activates automatically when the following repository secrets are set:
  - `WINDOWS_CERT_PFX_BASE64`: Base64-encoded `.pfx` code signing certificate
  - `WINDOWS_CERT_PASSWORD`: Password for the `.pfx` certificate
  - `WINDOWS_TIMESTAMP_URL`: *(Optional)* RFC 3161 timestamp server URL (defaults to DigiCert)
- When no certificate secrets are provided, the workflow transparently produces unsigned builds with verified `SHA256SUMS.txt` checksums and SLSA build provenance attestations. Unsigned Electron binaries may trigger Windows SmartScreen or heuristic antivirus warnings.
- This repository is open-source under the **MIT License** and structured cleanly for [SignPath Foundation](https://signpath.org/) open-source code signing or **Azure Trusted Signing**.

## Türkçe Özet

**WinSweep Driver Studio**, Windows 11 üzerinde eski/yetim DriverStore sürücü paketlerini ve kaldırılmış sürücülerden kalan CLSID/COM kayıt defteri anahtarlarını şeffaf, yedekli ve güvenli biçimde inceleyip temizlemek için geliştirilmiş açık kaynaklı (MIT lisanslı) bir bakım uygulamasıdır.

- **İndirme**: GitHub → **Actions** → yeşil tikli **Build Windows 11 EXE** → **Artifacts** → **`WinSweep-Driver-Studio-Windows`** (önerilen: `WinSweep-Driver-Studio-Win64.zip`).
- **Doğrulama**: PowerShell’de `Get-FileHash .\WinSweep-Driver-Studio-Win64.zip -Algorithm SHA256` veya CMD’de `certutil -hashfile WinSweep-Driver-Studio-Win64.zip SHA256` çıktısını `SHA256SUMS.txt` ile karşılaştırın. İsteğe bağlı olarak `gh attestation verify` ile derleme kaynağını (SLSA provenance) doğrulayabilirsiniz.
- **Güvenlik**: Masaüstü çalışma zamanında gizli `powershell.exe` çağrısı, `%TEMP%` açıcı `portable` paket ve varsayılan `/force` parametresi yoktur. Silme/kaldırma/geri yükleme işlemleri varsayılan `dry-run` korumalıdır ve her kayıt defteri silme işleminden önce doğrulanmış `.reg` yedeği alınır.
- **Test & Yerel Derleme**: `npm test` · `bun install --frozen-lockfile && bun run dev`
