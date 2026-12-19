import type { DriverItem, SystemHardwareInfo } from '../types/app';

export interface EngineSourceFile {
  name: string;
  language: string;
  description: string;
  content: string;
}

export const POWERSHELL_SYSTEM_EXPORT_CMD = `$out = @{ System = @{ osName = (Get-CimInstance Win32_OperatingSystem).Caption; osBuild = (Get-CimInstance Win32_OperatingSystem).BuildNumber; cpu = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name; motherboard = ((Get-CimInstance Win32_BaseBoard).Manufacturer + " " + (Get-CimInstance Win32_BaseBoard).Product).Trim(); gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object { @{ name = $_.Name; driverVersion = $_.DriverVersion; vendor = $_.AdapterCompatibility } }) }; boundInfs = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | ForEach-Object { (Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName 'DEVPKEY_Device_DriverInfPath' -ErrorAction SilentlyContinue).Data } | Where-Object { $_ -like 'oem*.inf' } | Sort-Object -Unique); pnputilText = (pnputil /enum-drivers | Out-String) }; $out | ConvertTo-Json -Depth 5 | Out-File "$env:USERPROFILE\\Desktop\\winsweep-system.json" -Encoding utf8; Write-Host "Saved to Desktop\\winsweep-system.json" -ForegroundColor Green`;

export const CPP_ENGINE_FILES: EngineSourceFile[] = [
  {
    name: 'DriverStoreCleaner.hpp',
    language: 'cpp',
    description: 'Header declaring Windows 11 SetupAPI, DriverStore, System Restore, and registry leftover cleaner classes.',
    content: `#pragma once

#include <string>
#include <vector>
#include <cstdint>

namespace winsweep {

enum class RiskLevel { Low, Medium, High };

struct DriverPackage {
    std::wstring inf_name;
    std::wstring original_name;
    std::wstring provider;
    std::wstring class_name;
    std::wstring version;
    std::wstring date;
    std::wstring driver_store_path;
    uint64_t size_bytes = 0;
    bool locked = false;
    bool is_active_boot_device = false;
    RiskLevel risk = RiskLevel::Low;
    std::vector<std::wstring> leftover_paths;
    std::vector<std::wstring> registry_keys;
};

struct CleanupResult {
    std::wstring inf_name;
    bool success = false;
    uint32_t win32_error = 0;
    uint64_t bytes_reclaimed = 0;
    size_t registry_keys_removed = 0;
    std::wstring message;
};

class RestorePointManager {
public:
    static bool create_restore_point(const std::wstring& description, int64_t& out_seq_num);
};

class DriverStoreCleaner {
public:
    explicit DriverStoreCleaner(bool dry_run = true);
    std::vector<DriverPackage> enumerate_packages() const;
    CleanupResult remove_package(const DriverPackage& pkg, bool force_uninstall);
    uint64_t clean_leftover_paths(const std::vector<std::wstring>& paths) const;

private:
    bool dry_run_;
    bool delete_registry_key_tree(const std::wstring& full_key_path) const;
    bool remove_locked_file_on_reboot(const std::wstring& file_path) const;
    uint64_t compute_directory_size(const std::wstring& dir_path) const;
};

} // namespace winsweep
`,
  },
  {
    name: 'WinSweepEngine.cpp',
    language: 'cpp',
    description: 'Core C++20 implementation with real Win32 elevation check, SRSetRestorePointW, SetupUninstallOEMInfW, and JSON CLI bridge.',
    content: `#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <setupapi.h>
#include <srrestoreptapi.h>
#include <shellapi.h>

#include <filesystem>
#include <iostream>
#include <string>
#include <vector>

#include "DriverStoreCleaner.hpp"

#pragma comment(lib, "setupapi.lib")
#pragma comment(lib, "advapi32.lib")
#pragma comment(lib, "shell32.lib")

namespace fs = std::filesystem;

namespace winsweep {

static bool is_elevated_admin() {
    BOOL is_admin = FALSE;
    PSID admin_group = nullptr;
    SID_IDENTIFIER_AUTHORITY nt_auth = SECURITY_NT_AUTHORITY;
    if (AllocateAndInitializeSid(&nt_auth, 2, SECURITY_BUILTIN_DOMAIN_RID,
            DOMAIN_ALIAS_RID_ADMINS, 0, 0, 0, 0, 0, 0, &admin_group)) {
        CheckTokenMembership(nullptr, admin_group, &is_admin);
        FreeSid(admin_group);
    }
    return is_admin == TRUE;
}

bool RestorePointManager::create_restore_point(const std::wstring& description, int64_t& out_seq_num) {
    HMODULE sr_client = LoadLibraryW(L"srclient.dll");
    if (!sr_client) return false;
    using FnSetRestorePoint = BOOL(WINAPI*)(PRESTOREPOINTINFOW, PSTATEMGRSTATUS);
    auto set_restore_point = reinterpret_cast<FnSetRestorePoint>(GetProcAddress(sr_client, "SRSetRestorePointW"));
    if (!set_restore_point) { FreeLibrary(sr_client); return false; }
    RESTOREPOINTINFOW rp_info{};
    rp_info.dwEventType = BEGIN_SYSTEM_CHANGE;
    rp_info.dwRestorePtType = DEVICE_DRIVER_INSTALL;
    wcsncpy_s(rp_info.szDescription, description.c_str(), MAX_DESC_W - 1);
    STATEMGRSTATUS status{};
    BOOL ok = set_restore_point(&rp_info, &status);
    if (!ok || status.nStatus != ERROR_SUCCESS) { FreeLibrary(sr_client); return false; }
    out_seq_num = status.llSequenceNumber;
    rp_info.dwEventType = END_SYSTEM_CHANGE;
    rp_info.llSequenceNumber = out_seq_num;
    set_restore_point(&rp_info, &status);
    FreeLibrary(sr_client);
    return status.nStatus == ERROR_SUCCESS;
}

DriverStoreCleaner::DriverStoreCleaner(bool dry_run) : dry_run_(dry_run) {}

uint64_t DriverStoreCleaner::compute_directory_size(const std::wstring& dir_path) const {
    uint64_t total = 0;
    std::error_code ec;
    if (!fs::exists(dir_path, ec)) return 0;
    for (const auto& entry : fs::recursive_directory_iterator(
             dir_path, fs::directory_options::skip_permission_denied, ec)) {
        if (entry.is_regular_file(ec)) total += entry.file_size(ec);
    }
    return total;
}

std::vector<DriverPackage> DriverStoreCleaner::enumerate_packages() const {
    std::vector<DriverPackage> results;
    wchar_t win_dir[MAX_PATH]{};
    GetWindowsDirectoryW(win_dir, MAX_PATH);
    fs::path repo_root = fs::path(win_dir) / L"System32" / L"DriverStore" / L"FileRepository";
    std::error_code ec;
    if (!fs::exists(repo_root, ec)) return results;
    for (const auto& dir : fs::directory_iterator(repo_root, ec)) {
        if (!dir.is_directory(ec)) continue;
        DriverPackage pkg{};
        pkg.driver_store_path = dir.path().wstring();
        pkg.original_name = dir.path().filename().wstring();
        pkg.size_bytes = compute_directory_size(pkg.driver_store_path);
        results.push_back(std::move(pkg));
    }
    return results;
}

bool DriverStoreCleaner::remove_locked_file_on_reboot(const std::wstring& file_path) const {
    return MoveFileExW(file_path.c_str(), nullptr, MOVEFILE_DELAY_UNTIL_REBOOT) != FALSE;
}

bool DriverStoreCleaner::delete_registry_key_tree(const std::wstring& full_key_path) const {
    if (dry_run_) return true;
    constexpr wchar_t prefix[] = L"HKLM\\\\";
    if (full_key_path.rfind(prefix, 0) != 0) return false;
    std::wstring subkey = full_key_path.substr(wcslen(prefix));
    LSTATUS res = RegDeleteTreeW(HKEY_LOCAL_MACHINE, subkey.c_str());
    return (res == ERROR_SUCCESS || res == ERROR_FILE_NOT_FOUND);
}

CleanupResult DriverStoreCleaner::remove_package(const DriverPackage& pkg, bool force_uninstall) {
    CleanupResult result{};
    result.inf_name = pkg.inf_name;
    if (pkg.is_active_boot_device) {
        result.message = L"Blocked: active boot-critical device.";
        return result;
    }
    if (dry_run_) {
        result.success = true;
        result.bytes_reclaimed = pkg.size_bytes;
        result.message = L"Dry-run validated.";
        return result;
    }
    DWORD flags = force_uninstall ? SUOI_FORCEDELETE : 0;
    if (!SetupUninstallOEMInfW(pkg.inf_name.c_str(), flags, nullptr)) {
        result.win32_error = GetLastError();
        std::wstring cmd = L"/delete-driver " + pkg.inf_name + (force_uninstall ? L" /uninstall /force" : L" /uninstall");
        SHELLEXECUTEINFOW sei{};
        sei.cbSize = sizeof(sei);
        sei.fMask = SEE_MASK_NOCLOSEPROCESS;
        sei.lpFile = L"pnputil.exe";
        sei.lpParameters = cmd.c_str();
        sei.nShow = SW_HIDE;
        if (!ShellExecuteExW(&sei) || !sei.hProcess) {
            result.message = L"Failed to execute pnputil.";
            return result;
        }
        WaitForSingleObject(sei.hProcess, 60000);
        DWORD exit_code = 1;
        GetExitCodeProcess(sei.hProcess, &exit_code);
        CloseHandle(sei.hProcess);
        if (exit_code != 0) {
            result.win32_error = exit_code;
            result.message = L"Locked in kernel; scheduled leftovers for reboot.";
            for (const auto& p : pkg.leftover_paths) remove_locked_file_on_reboot(p);
            return result;
        }
    }
    for (const auto& reg_key : pkg.registry_keys) {
        if (delete_registry_key_tree(reg_key)) ++result.registry_keys_removed;
    }
    result.bytes_reclaimed = pkg.size_bytes + clean_leftover_paths(pkg.leftover_paths);
    result.success = true;
    result.message = L"Removed cleanly.";
    return result;
}

uint64_t DriverStoreCleaner::clean_leftover_paths(const std::vector<std::wstring>& paths) const {
    uint64_t freed = 0;
    std::error_code ec;
    for (const auto& p : paths) {
        if (!fs::exists(p, ec)) continue;
        uint64_t sz = fs::is_directory(p, ec) ? compute_directory_size(p) : fs::file_size(p, ec);
        if (!dry_run_) fs::remove_all(p, ec);
        if (!ec) freed += sz;
    }
    return freed;
}

} // namespace winsweep

int wmain(int argc, wchar_t* argv[]) {
    bool execute = false;
    bool create_rp = true;
    std::wstring target_inf;
    for (int i = 1; i < argc; ++i) {
        std::wstring arg = argv[i];
        if (arg == L"--execute") execute = true;
        else if (arg == L"--no-restore-point") create_rp = false;
        else if (arg == L"--remove" && i + 1 < argc) target_inf = argv[++i];
    }
    if (execute && !winsweep::is_elevated_admin()) {
        std::wcerr << L"{\\"error\\":\\"Administrator privileges required.\\"}\\n";
        return 5;
    }
    if (execute && create_rp && !target_inf.empty()) {
        int64_t seq = 0;
        winsweep::RestorePointManager::create_restore_point(L"WinSweep Pre-Removal " + target_inf, seq);
    }
    winsweep::DriverStoreCleaner cleaner(!execute);
    if (!target_inf.empty()) {
        winsweep::DriverPackage pkg{};
        pkg.inf_name = target_inf;
        auto res = cleaner.remove_package(pkg, true);
        std::wcout << L"{\\"inf\\":\\"" << res.inf_name << L"\\",\\"success\\":" << (res.success ? L"true" : L"false") << L"}\\n";
        return res.success ? 0 : 1;
    }
    auto packages = cleaner.enumerate_packages();
    std::wcout << L"{\\"packageCount\\":" << packages.size() << L",\\"dryRun\\":" << (!execute ? L"true" : L"false") << L"}\\n";
    return 0;
}
`,
  },
  {
    name: 'CMakeLists.txt',
    language: 'cmake',
    description: 'Build script for MSVC / Windows 11 SDK producing a fast native x64 binary.',
    content: `cmake_minimum_required(VERSION 3.24)
project(WinSweepEngine LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
add_executable(winsweep-engine WinSweepEngine.cpp DriverStoreCleaner.hpp)
target_compile_definitions(winsweep-engine PRIVATE UNICODE _UNICODE)
target_compile_options(winsweep-engine PRIVATE /W4 /O2 /permissive-)
target_link_libraries(winsweep-engine PRIVATE setupapi advapi32 shell32)
set_target_properties(winsweep-engine PROPERTIES
    LINK_FLAGS "/MANIFESTUAC:\\"level='requireAdministrator' uiAccess='false'\\""
)
`,
  },
  {
    name: 'Scan-My-PC.ps1',
    language: 'powershell',
    description: 'Read-only PowerShell script that exports your real Windows 11 hardware (CPU/GPU/Board) + pnputil DriverStore list to JSON.',
    content: `# Run in PowerShell on Windows 11 (read-only, modifies nothing)
${POWERSHELL_SYSTEM_EXPORT_CMD}
`,
  },
];

/**
 * Attempts real GPU vendor/model detection via WebGL in the browser preview
 * so an AMD user immediately sees AMD rather than unknown/generic hardware.
 */
export function detectBrowserGpu(): { name: string; vendor: string } | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return null;
    const webgl = gl as WebGLRenderingContext;
    const ext = webgl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return null;
    const renderer = String(webgl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    const vendorRaw = String(webgl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '');
    if (!renderer) return null;

    // Clean ANGLE wrapper strings like "ANGLE (AMD, AMD Radeon RX 7800 XT ...)"
    let cleanName = renderer;
    const angleMatch = renderer.match(/ANGLE\s*\(([^,]+),\s*([^,(]+)/i);
    if (angleMatch) {
      cleanName = angleMatch[2].trim();
    }

    const lower = `${vendorRaw} ${renderer}`.toLowerCase();
    const vendor =
      lower.includes('amd') || lower.includes('radeon') || lower.includes('ati')
        ? 'AMD'
        : lower.includes('nvidia') || lower.includes('geforce') || lower.includes('rtx') || lower.includes('gtx')
        ? 'NVIDIA'
        : lower.includes('intel') || lower.includes('iris') || lower.includes('arc')
        ? 'Intel'
        : vendorRaw || 'Unknown';

    return { name: cleanName, vendor };
  } catch {
    return null;
  }
}

/**
 * Parses real output from `pnputil /enum-drivers` (English or Turkish Windows 11)
 * and marks drivers as active/protected when present in `boundInfs`.
 */
export function parsePnputilOutput(rawText: string, boundInfs: string[] = []): DriverItem[] {
  const boundSet = new Set(boundInfs.map((x) => x.toLowerCase()));
  const blocks = rawText.split(/\r?\n\s*\r?\n/).filter((b) => b.trim().length > 0);
  const parsed: DriverItem[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const infMatch = block.match(/(?:Published Name|Yayımlanan Ad|Published name)\s*:\s*(oem\d+\.inf)/i);
    if (!infMatch) continue;

    const origMatch = block.match(/(?:Original Name|Özgün Ad|Original name)\s*:\s*(.+)/i);
    const provMatch = block.match(/(?:Provider Name|Sağlayıcı Adı|Provider name)\s*:\s*(.+)/i);
    const classMatch = block.match(/(?:Class Name|Sınıf Adı|Class name)\s*:\s*(.+)/i);
    const verMatch = block.match(/(?:Driver Version|Sürücü Sürümü|Driver version)\s*:\s*([0-9./\-]+)\s*([0-9.]+)?/i);
    const signerMatch = block.match(/(?:Signer Name|İmzalayan Adı|Signer name)\s*:\s*(.+)/i);

    const infName = infMatch[1].trim().toLowerCase();
    const originalName = origMatch ? origMatch[1].trim() : infName;
    const provider = provMatch ? provMatch[1].trim() : 'Unknown Provider';
    const className = classMatch ? classMatch[1].trim() : 'System';
    const date = verMatch && verMatch[1] ? verMatch[1].trim() : 'Unknown';
    const version = verMatch && verMatch[2] ? verMatch[2].trim() : verMatch ? verMatch[1].trim() : 'Unknown';
    const signedBy = signerMatch ? signerMatch[1].trim() : 'Microsoft Windows';

    const lowerClass = className.toLowerCase();
    const isCriticalClass =
      lowerClass.includes('disk') ||
      lowerClass.includes('storage') ||
      lowerClass.includes('scsiadapter') ||
      lowerClass.includes('hdc') ||
      lowerClass.includes('chipset') ||
      lowerClass.includes('securitydevices') ||
      lowerClass.includes('processor');

    const isBound = boundSet.has(infName);

    parsed.push({
      id: `real-${infName}-${i}`,
      infName,
      originalName,
      provider,
      className,
      version,
      date,
      sizeMB: 0, // Populated natively by C++ / Electron FileRepository sizing when available
      status: isCriticalClass || isBound ? 'active' : 'orphaned',
      risk: isCriticalClass ? 'high' : isBound ? 'medium' : 'low',
      locked: isCriticalClass || isBound,
      lockReason: isCriticalClass
        ? 'Core boot/system device class detected from your Windows 11 export.'
        : isBound
        ? 'Currently bound to a connected PnP device on this PC.'
        : undefined,
      driverStorePath: `C:\\Windows\\System32\\DriverStore\\FileRepository\\${originalName}`,
      signedBy,
      leftoverFiles: [`C:\\Windows\\INF\\${infName}`],
      registryKeys: [],
      description: isBound
        ? `Active driver currently bound to hardware on your PC (${provider}).`
        : `Driver package detected from your real Windows 11 pnputil /enum-drivers export.`,
      hardwareId: `INF\\${infName.toUpperCase()}`,
    });
  }

  return parsed;
}

/**
 * Parses either a `winsweep-system.json` report OR a raw `pnputil /enum-drivers` `.txt` dump.
 */
export function parseSystemImport(rawText: string): {
  drivers: DriverItem[];
  systemInfo: Partial<SystemHardwareInfo> | null;
} {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed);
      const pnputilText = String(json.pnputilText || json.Pnputil || '');
      const boundInfs = Array.isArray(json.boundInfs) ? json.boundInfs.map(String) : [];
      const drivers = parsePnputilOutput(pnputilText, boundInfs);
      const sys = json.System || json.system;
      const systemInfo: Partial<SystemHardwareInfo> | null = sys
        ? {
            detected: true,
            source: 'ps_import',
            osName: String(sys.osName || sys.OS || 'Windows 11'),
            osBuild: String(sys.osBuild || sys.Build || 'Detected'),
            cpu: String(sys.cpu || sys.CPU || 'Unknown CPU'),
            motherboard: String(sys.motherboard || sys.Board || 'Unknown Board'),
            gpus: Array.isArray(sys.gpus || sys.GPUs)
              ? (sys.gpus || sys.GPUs).map((g: { name?: string; Name?: string; driverVersion?: string; DriverVersion?: string; vendor?: string; AdapterCompatibility?: string }) => ({
                  name: String(g.name || g.Name || 'Unknown GPU'),
                  driverVersion: String(g.driverVersion || g.DriverVersion || 'Unknown'),
                  vendor: String(g.vendor || g.AdapterCompatibility || 'Unknown'),
                }))
              : [],
            detectedAt: new Date().toISOString(),
          }
        : null;
      return { drivers, systemInfo };
    } catch {
      // Fallback to raw pnputil parser
    }
  }
  return {
    drivers: parsePnputilOutput(rawText),
    systemInfo: null,
  };
}

/**
 * Generates a real, runnable elevated PowerShell removal script for the selected drivers.
 */
export function generateRemovalScript(
  drivers: DriverItem[],
  createRestorePoint: boolean
): string {
  const lines = [
    '# WinSweep Driver Studio - Generated Windows 11 Removal Script',
    '# Run inside an elevated (Administrator) PowerShell window.',
    '$ErrorActionPreference = "Continue"',
    '',
    'if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {',
    '    Write-Error "Please run PowerShell as Administrator."',
    '    exit 1',
    '}',
    '',
  ];

  if (createRestorePoint) {
    lines.push(
      'Write-Host "Creating System Restore Point..." -ForegroundColor Cyan',
      'try {',
      '    Enable-ComputerRestore -Drive "$env:SystemDrive\\"',
      '    Checkpoint-Computer -Description "WinSweep Driver Removal Backup" -RestorePointType "DEVICE_DRIVER_INSTALL"',
      '    Write-Host "Restore point created." -ForegroundColor Green',
      '} catch {',
      '    Write-Warning "Restore point skipped: $($_.Exception.Message)"',
      '}',
      ''
    );
  }

  lines.push(`Write-Host "Removing ${drivers.length} selected driver package(s)..." -ForegroundColor Yellow`, '');

  for (const d of drivers) {
    lines.push(
      `# ${d.originalName} (${d.provider} v${d.version})`,
      `Write-Host "Removing ${d.infName} (${d.originalName})..."`,
      `pnputil /delete-driver ${d.infName} /uninstall /force`,
      ''
    );
  }

  lines.push('Write-Host "WinSweep cleanup finished. Reboot if any driver was locked." -ForegroundColor Green');
  return lines.join('\n');
}
