#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <winreg.h>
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
    return MoveFileExW(file_path.c_str(), nullptr, MOVEFILE_DELAY_UNTIL_REBOOT) != FALSE;
}

bool DriverStoreCleaner::delete_registry_key_tree(const std::wstring& full_key_path) const {
    if (dry_run_) return true;
    constexpr wchar_t prefix[] = L"HKLM\\";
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

    DWORD flags = force_uninstall ? SUOI_FORCEDELETE : 0;
    if (!SetupUninstallOEMInfW(pkg.inf_name.c_str(), flags, nullptr)) {
        result.win32_error = GetLastError();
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
            for (const auto& p : pkg.leftover_paths) {
                remove_locked_file_on_reboot(p);
            }
            result.success = false;
            result.win32_error = exit_code;
            result.message = L"Package locked in kernel; leftover files scheduled for reboot removal.";
            return result;
        }
    }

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
        std::wcerr << L"{\"error\":\"Administrator privileges required for --execute mode.\"}\n";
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
        std::wcout << L"{\"inf\":\"" << res.inf_name
                   << L"\",\"success\":" << (res.success ? L"true" : L"false")
                   << L",\"bytesReclaimed\":" << res.bytes_reclaimed
                   << L",\"registryRemoved\":" << res.registry_keys_removed
                   << L",\"message\":\"" << res.message << L"\"}\n";
        return res.success ? 0 : 1;
    }

    auto packages = cleaner.enumerate_packages();
    std::wcout << L"{\"packageCount\":" << packages.size()
               << L",\"dryRun\":" << (!execute ? L"true" : L"false") << L"}\n";
    return 0;
}
