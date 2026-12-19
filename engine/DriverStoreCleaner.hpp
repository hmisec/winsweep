#pragma once

#include <string>
#include <vector>
#include <cstdint>

namespace winsweep {

enum class RiskLevel {
    Low,
    Medium,
    High
};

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
