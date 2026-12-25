cmake_minimum_required(VERSION 3.16)
project(cpp_service LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(NOT CMAKE_BUILD_TYPE)
    set(CMAKE_BUILD_TYPE Release)
endif()

find_package(Drogon CONFIG REQUIRED)
find_package(PkgConfig REQUIRED)
pkg_check_modules(PQXX REQUIRED IMPORTED_TARGET libpqxx)
find_package(OpenSSL REQUIRED)
# libpqxx.pc does not always pull in libpq, so link it explicitly and attach
# it to the pkg-config target to keep the linker order correct for the static
# libpqxx archive.
find_library(PQ_LIB NAMES pq REQUIRED)
target_link_libraries(PkgConfig::PQXX INTERFACE ${PQ_LIB})

add_executable(cpp_service
    src/main.cpp
    src/ingest_controller.cpp
    src/ws_controller.cpp
    src/db_writer.cpp
    src/jwt_utils.cpp
)

target_include_directories(cpp_service PRIVATE src)
target_link_libraries(cpp_service
    PRIVATE
        Drogon::Drogon
        PkgConfig::PQXX
        OpenSSL::Crypto
        ${PQ_LIB}
)
