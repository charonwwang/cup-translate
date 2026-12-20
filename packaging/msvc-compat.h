#pragma once
// eSpeak's compatibility headers query a GCC/Clang extension without a guard.
// MSVC has no include_next, so use the existing Windows implementation.
#if defined(_MSC_VER) && !defined(__has_include_next)
#define __has_include_next(header) 0
#endif
