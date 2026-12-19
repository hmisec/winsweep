cmake_minimum_required(VERSION 3.24)
project(WinSweepEngine LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreadedDLL")

add_executable(winsweep-engine
    WinSweepEngine.cpp
    DriverStoreCleaner.hpp
    version.rc
)

target_compile_definitions(winsweep-engine PRIVATE UNICODE _UNICODE _CRT_SECURE_NO_WARNINGS)
target_compile_options(winsweep-engine PRIVATE /W3 /O2 /EHsc)
target_link_libraries(winsweep-engine PRIVATE setupapi advapi32 shell32 srclient)
