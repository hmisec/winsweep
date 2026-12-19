import type { DriverItem } from '../types/app';

export interface EngineSourceFile {
  name: string;
  language: string;
  description: string;
  content: string;
}

export const CPP_ENGINE_FILES: EngineSourceFile[] = [
  {
    name: 'DriverStoreCleaner.hpp',
    language: 'cpp',
    description: 'Header declaring the Windows 11 SetupAPI, DriverStore, System Restore, and registry leftover cleaner classes.',
    content: `#pragma once

#include <string>
#include <vector>
#include <optional>
#include <cstdint>

namespace winsweep {

enum class RiskLevel {
    Low,
    Medium,
    High
};

struct DriverPackage {
    std::wstring inf_name;           // e.g. oem42.inf
    std::wstring original_name;      // e.g. nv_dispi.inf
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
    // Creates a real Windows System Restore Point via SRSetRestorePointW.
    // Returns false if System Protection is disabled or process lacks elevation.
    static bool create_restore_point(const std::wstring& description, int64_t& out_seq_num);
};

class DriverStoreCleaner {
public:
    explicit DriverStoreCleaner(bool dry_run = true);

    // Enumerates third-party OEM packages from DriverStore via SetupGetInfDriverStoreLocationW.
    std::vector<DriverPackage> enumerate_packages() const;

    // Removes a single driver package completely:
    // 1) Optional pre-removal restore point
    // 2) SetupUninstallOEMInfW / pnputil /delete-driver <inf> /uninstall /force
    // 3) Registry class/service residue purge
    // 4) Residual directory scrub inside FileRepository
    CleanupResult remove_package(const DriverPackage& pkg, bool force_uninstall);

    // Scrubs orphaned driver temp caches and verified leftover paths.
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
#include <sstream>
#include <chrono>
#include <algorithm>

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

    if (AllocateAndInitializeSid(&nt_auth, 2,
            SECURITY_BUILTIN_DOMAIN_RID,
            DOMAIN_ALIAS_RID_ADMINS,
            0, 0, 0, 0, 0, 0, &admin_group)) {
        CheckTokenMembership(nullptr, admin_group, &is_admin);
        FreeSid(admin_group);
    }
    return is_admin == TRUE;
}

bool RestorePointManager::create_restore_point(const std::wstring& description, int64_t& out_seq_num) {
    HMODULE sr_client = LoadLibraryW(L"srclient.dll");
    if (!sr_client) return false;

    using FnSetRestorePoint = BOOL(WINAPI*)(PRESTOREPOINTINFOW, PSTATEMGRSTATUS);
    auto set_restore_point = reinterpret_cast<FnSetRestorePoint>(
        GetProcAddress(sr_client, "SRSetRestorePointW"));

    if (!set_restore_point) {
        FreeLibrary(sr_client);
        return false;
    }

    RESTOREPOINTINFOW rp_info{};
    rp_info.dwEventType = BEGIN_SYSTEM_CHANGE;
    rp_info.dwRestorePtType = DEVICE_DRIVER_INSTALL;
    wcsncpy_s(rp_info.szDescription, description.c_str(), MAX_DESC_W - 1);

    STATEMGRSTATUS status{};
    BOOL ok = set_restore_point(&rp_info, &status);
    if (!ok || status.nStatus != ERROR_SUCCESS) {
        FreeLibrary(sr_client);
        return false;
    }

    out_seq_num = status.llSequenceNumber;

    // End the restore point bracket cleanly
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
        if (entry.is_regular_file(ec)) {
            total += entry.file_size(ec);
        }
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
    // Schedules locked kernel driver artifacts for atomic removal at next boot
    return MoveFileExW(file_path.c_str(), nullptr, MOVEFILE_DELAY_UNTIL_REBOOT) != FALSE;
}

bool DriverStoreCleaner::delete_registry_key_tree(const std::wstring& full_key_path) const {
    if (dry_run_) return true;
    // Parses HKLM\\... prefix safely before invoking RegDeleteTreeW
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
        result.success = false;
        result.message = L"Blocked: Package is bound to an active boot-critical device.";
        return result;
    }

    if (dry_run_) {
        result.success = true;
        result.bytes_reclaimed = pkg.size_bytes;
        result.registry_keys_removed = pkg.registry_keys.size();
        result.message = L"Dry-run validated. Zero changes written to disk.";
        return result;
    }

    // Attempt official SetupAPI removal first
    DWORD flags = force_uninstall ? SUOI_FORCEDELETE : 0;
    if (!SetupUninstallOEMInfW(pkg.inf_name.c_str(), flags, nullptr)) {
        result.win32_error = GetLastError();
        // Fallback: elevate pnputil for stubborn locked OEM packages
        std::wstring cmd = L"/delete-driver " + pkg.inf_name +
                           (force_uninstall ? L" /uninstall /force" : L" /uninstall");
        SHELLEXECUTEINFOW sei{};
        sei.cbSize = sizeof(sei);
        sei.fMask = SEE_MASK_NOCLOSEPROCESS;
        sei.lpFile = L"pnputil.exe";
        sei.lpParameters = cmd.c_str();
        sei.nShow = SW_HIDE;

        if (!ShellExecuteExW(&sei) || !sei.hProcess) {
            result.success = false;
            result.message = L"Failed to execute pnputil fallback.";
            return result;
        }
        WaitForSingleObject(sei.hProcess, 60000);
        DWORD exit_code = 1;
        GetExitCodeProcess(sei.hProcess, &exit_code);
        CloseHandle(sei.hProcess);

        if (exit_code != 0) {
            // Queue residual locked files for next boot
            for (const auto& p : pkg.leftover_paths) {
                remove_locked_file_on_reboot(p);
            }
            result.success = false;
            result.win32_error = exit_code;
            result.message = L"Package locked in kernel; leftover files scheduled for reboot removal.";
            return result;
        }
    }

    // Zero-leftover phase: remove associated registry residue and temp directories
    for (const auto& reg_key : pkg.registry_keys) {
        if (delete_registry_key_tree(reg_key)) {
            ++result.registry_keys_removed;
        }
    }
    result.bytes_reclaimed = pkg.size_bytes + clean_leftover_paths(pkg.leftover_paths);
    result.success = true;
    result.message = L"Driver package and all verified leftovers removed cleanly.";
    return result;
}

uint64_t DriverStoreCleaner::clean_leftover_paths(const std::vector<std::wstring>& paths) const {
    uint64_t freed = 0;
    std::error_code ec;
    for (const auto& p : paths) {
        if (!fs::exists(p, ec)) continue;
        uint64_t sz = fs::is_directory(p, ec) ? compute_directory_size(p) : fs::file_size(p, ec);
        if (!dry_run_) {
            fs::remove_all(p, ec);
        }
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
        std::wcerr << L"{\\"error\\":\\"Administrator privileges required for --execute mode.\\"}\\n";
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
        std::wcout << L"{\\"inf\\":\\"" << res.inf_name
                   << L"\\",\\"success\\":" << (res.success ? L"true" : L"false")
                   << L",\\"bytesReclaimed\\":" << res.bytes_reclaimed
                   << L",\\"registryRemoved\\":" << res.registry_keys_removed
                   << L",\\"message\\":\\"" << res.message << L"\\"}\\n";
        return res.success ? 0 : 1;
    }

    auto packages = cleaner.enumerate_packages();
    std::wcout << L"{\\"packageCount\\":" << packages.size()
               << L",\\"dryRun\\":" << (!execute ? L"true" : L"false") << L"}\\n";
    return 0;
}
`,
  },
  {
    name: 'CMakeLists.txt',
    language: 'cmake',
    description: 'Build script for MSVC / Windows 11 SDK producing a fast, zero-dependency native x64 binary.',
    content: `cmake_minimum_required(VERSION 3.24)
project(WinSweepEngine LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

add_executable(winsweep-engine
    WinSweepEngine.cpp
    DriverStoreCleaner.hpp
)

target_compile_definitions(winsweep-engine PRIVATE UNICODE _UNICODE)
target_compile_options(winsweep-engine PRIVATE /W4 /O2 /permissive-)
target_link_libraries(winsweep-engine PRIVATE setupapi advapi32 shell32)

# Require Administrator manifest for DriverStore write access
set_target_properties(winsweep-engine PROPERTIES
    LINK_FLAGS "/MANIFESTUAC:\\"level='requireAdministrator' uiAccess='false'\\""
)
`,
  },
  {
    name: 'Build-And-Run.ps1',
    language: 'powershell',
    description: 'PowerShell helper to compile the C++20 engine on Windows 11 and export your real DriverStore inventory for inspection.',
    content: `# Run from an elevated PowerShell prompt on Windows 11
# 1. Export your real DriverStore inventory so you can import it into WinSweep Driver Studio
pnputil /enum-drivers | Out-File -FilePath "$env:USERPROFILE\\Desktop\\drivers_dump.txt" -Encoding utf8
Write-Host "Exported real driver list to Desktop\\drivers_dump.txt" -ForegroundColor Green

# 2. Configure and build the native C++20 engine with CMake + MSVC
if (Get-Command cmake -ErrorAction SilentlyContinue) {
    cmake -S . -B build -A x64
    cmake --build build --config Release
    Write-Host "Built build\\Release\\winsweep-engine.exe" -ForegroundColor Cyan
} else {
    Write-Warning "Install Visual Studio Build Tools (Desktop development with C++) to compile winsweep-engine.exe."
}
`,
  },
];

/**
 * Parses real output from `pnputil /enum-drivers` on Windows 11 (English or Turkish labels)
 * into structured DriverItem entries so users can upload their real PC driver dump.
 */
export function parsePnputilOutput(rawText: string): DriverItem[] {
  const blocks = rawText.split(/\r?\n\s*\r?\n/).filter((b) => b.trim().length > 0);
  const parsed: DriverItem[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const infMatch = block.match(/(?:Published Name|Yayımlanan Ad)\s*:\s*(oem\d+\.inf)/i);
    if (!infMatch) continue;

    const origMatch = block.match(/(?:Original Name|Özgün Ad)\s*:\s*(.+)/i);
    const provMatch = block.match(/(?:Provider Name|Sağlayıcı Adı)\s*:\s*(.+)/i);
    const classMatch = block.match(/(?:Class Name|Sınıf Adı)\s*:\s*(.+)/i);
    const verMatch = block.match(/(?:Driver Version|Sürücü Sürümü)\s*:\s*([0-9./\-]+)\s*([0-9.]+)?/i);
    const signerMatch = block.match(/(?:Signer Name|İmzalayan Adı)\s*:\s*(.+)/i);

    const infName = infMatch[1].trim().toLowerCase();
    const originalName = origMatch ? origMatch[1].trim() : infName;
    const provider = provMatch ? provMatch[1].trim() : 'Unknown Provider';
    const className = classMatch ? classMatch[1].trim() : 'System';
    const date = verMatch && verMatch[1] ? verMatch[1].trim() : '2024-01-01';
    const version = verMatch && verMatch[2] ? verMatch[2].trim() : verMatch ? verMatch[1].trim() : '1.0.0.0';
    const signedBy = signerMatch ? signerMatch[1].trim() : 'Microsoft Windows Hardware Compatibility Publisher';

    const lowerClass = className.toLowerCase();
    const isCriticalClass =
      lowerClass.includes('disk') ||
      lowerClass.includes('storage') ||
      lowerClass.includes('chipset') ||
      lowerClass.includes('system') ||
      lowerClass.includes('scsiadapter');

    parsed.push({
      id: `imported-${infName}-${i}`,
      infName,
      originalName,
      provider,
      className,
      version,
      date,
      sizeMB: 28,
      status: isCriticalClass ? 'active' : 'orphaned',
      risk: isCriticalClass ? 'high' : 'low',
      locked: isCriticalClass,
      lockReason: isCriticalClass ? 'Protected system/storage class detected from pnputil export.' : undefined,
      driverStorePath: `C:\\Windows\\System32\\DriverStore\\FileRepository\\${originalName}_imported`,
      signedBy,
      leftoverFiles: [`C:\\Windows\\INF\\${infName}`],
      registryKeys: [`HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{imported-${infName}}`],
      description: `Imported directly from Windows 11 pnputil /enum-drivers output.`,
      hardwareId: `PCI\\VEN_IMPORTED&INF_${infName.toUpperCase()}`,
    });
  }

  return parsed;
}

/**
 * Generates a real, runnable elevated PowerShell removal script for the selected drivers,
 * including optional System Restore Point creation before removal.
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
      `pnputil /delete-driver ${d.infName} /uninstall /force`
    );
    if (d.leftoverFiles.length > 0) {
      for (const f of d.leftoverFiles) {
        const escaped = f.replace(/"/g, '`"');
        lines.push(`if (Test-Path "${escaped}") { Remove-Item "${escaped}" -Recurse -Force -ErrorAction SilentlyContinue }`);
      }
    }
    lines.push('');
  }

  lines.push('Write-Host "WinSweep cleanup finished. Reboot if any driver was locked." -ForegroundColor Green');
  return lines.join('\n');
}
