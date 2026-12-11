# The per-team sandbox launcher (docs/fork/decisions/0002-authorization-boundary.md).
cmake_minimum_required(VERSION 3.18)
project(team-sandbox LANGUAGES C)

# Pinned: move it deliberately. A local checkout can be used instead with
# -DFETCHCONTENT_SOURCE_DIR_FIBREWALL=/path/to/fibrewall
set(FIBREWALL_REF "7a26ea28b1ceadeb50abcb805f4bf79cd5e8b226" CACHE STRING "Fibrewall commit, tag or branch")

include(FetchContent)
set(SBX_TESTS OFF CACHE BOOL "" FORCE)
set(CMAKE_RUNTIME_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/bin)
set(CMAKE_LIBRARY_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/bin)
FetchContent_Declare(fibrewall
  GIT_REPOSITORY https://github.com/bi0shacker001/fibrewall.git
  GIT_TAG ${FIBREWALL_REF})
FetchContent_MakeAvailable(fibrewall)

add_executable(team-sandbox team_sandbox.c)
target_link_libraries(team-sandbox PRIVATE sbx)
target_compile_options(team-sandbox PRIVATE -Wall -Wextra -Werror)
add_dependencies(team-sandbox sbx_child sbx-exec)
