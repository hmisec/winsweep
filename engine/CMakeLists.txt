cmake_minimum_required(VERSION 3.24)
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

set_target_properties(winsweep-engine PROPERTIES
    LINK_FLAGS "/MANIFESTUAC:\"level='requireAdministrator' uiAccess='false'\""
)
