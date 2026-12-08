#pragma once
#include <cstdint>
#include <cstddef>
#include <cstring>

namespace iridic {

class LinearArena {
public:
    void init(uint8_t* backing_buffer, size_t total_bytes) noexcept {
        base_ = backing_buffer;
        capacity_ = total_bytes;
        offset_ = 0;
        std::memset(base_, 0, capacity_);
    }

    template <typename T>
    T* alloc_aligned(size_t count, size_t alignment = 64) noexcept {
        uintptr_t current_addr = reinterpret_cast<uintptr_t>(base_ + offset_);
        uintptr_t aligned_addr = (current_addr + (alignment - 1)) & ~(alignment - 1);
        size_t padding = aligned_addr - current_addr;
        size_t required = padding + (sizeof(T) * count);

        if (offset_ + required > capacity_) {
            return nullptr; // Out of deterministic arena budget
        }

        offset_ += required;
        return reinterpret_cast<T*>(aligned_addr);
    }

    void reset() noexcept {
        offset_ = 0;
    }

    size_t bytes_used() const noexcept { return offset_; }

private:
    uint8_t* base_ = nullptr;
    size_t capacity_ = 0;
    size_t offset_ = 0;
};

} // namespace iridic