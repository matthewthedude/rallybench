// Horizon of every cell of a square height map: how much of the sky it sees, and how much of the disc of the sun over the hills around it. Compiled by make_hills.py:  clang++ -O3 -std=c++17 -shared -fPIC hill_light.cpp -o hill_light.so
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <thread>
#include <vector>
template <class F> static void par(int n, F f) { std::atomic<int> next{0}; int k = std::max(1u, std::thread::hardware_concurrency()); std::vector<std::thread> t; for (int i = 0; i < k; i++) t.emplace_back([&] { for (;;) { int a = next.fetch_add(8); if (a >= n) return; for (int y = a; y < std::min(n, a + 8); y++) f(y); } }); for (auto& q : t) q.join(); }
// two maps with the same centre law: fine one inside of the coarse one; rows = y. The ray changes to the coarse one where the fine one ends
struct Map { const float* z; float x0, y0, cell; int n; };
static inline bool at(const Map& m, float x, float y, float& z) { float u = (x - m.x0) / m.cell, v = (y - m.y0) / m.cell; if (!(u >= 0 && v >= 0 && u < m.n - 1.001f && v < m.n - 1.001f)) return false; int i = (int)u, j = (int)v; u -= i; v -= j; const float* p = m.z + (int64_t)j * m.n + i; z = (p[0] * (1 - u) + p[1] * u) * (1 - v) + (p[m.n] * (1 - u) + p[m.n + 1] * u) * v; return true; }
static float rise(const Map& A, const Map& B, float x, float y, float z, float dx, float dy, float r0, float step, float far_, float top) {        // tangent of the horizon
  float best = -1; for (float r = r0; r < far_; r *= step) { float h; if (!at(A, x + dx * r, y + dy * r, h) && !at(B, x + dx * r, y + dy * r, h)) break; best = std::max(best, (std::max(h, 0.f) - z) / r); if ((top - z) / r < best) break; } return best;
}
extern "C" {
// out: (n, n, 1 + suns): open sky 0..1 (cosine weighted, over a level plate), visible share of every sun. suns: azimuth, elevation (radians), half of the softness (radians)
void light(const float* fine, float fx, float fy, float fc, int fn, const float* wide, float wx, float wy, float wc, int wn, int which, const float* suns, int ns, int naz, float top, float* out) {
  Map A{fine, fx, fy, fc, fn}, B{wide, wx, wy, wc, wn}; const Map& M = which ? B : A;
  par(M.n, [&](int j) { for (int i = 0; i < M.n; i++) { float x = M.x0 + i * M.cell, y = M.y0 + j * M.cell, z = std::max(M.z[(int64_t)j * M.n + i], 0.f) + .4f * M.cell * .25f; float* o = out + ((int64_t)j * M.n + i) * (1 + ns); float sum = 0;
    for (int k = 0; k < naz; k++) { float t = 6.2831853f * (k + .5f) / naz, h = std::max(0.f, rise(A, B, x, y, z, std::sin(t), std::cos(t), M.cell * 1.5f, 1.16f, 5000, top)); sum += 1 / (1 + h * h); } o[0] = sum / naz;
    for (int s = 0; s < ns; s++) { float h = std::atan(rise(A, B, x, y, z, std::sin(suns[3 * s]), std::cos(suns[3 * s]), M.cell * 1.5f, 1.02f, 9000, top)), e = suns[3 * s + 1], w = suns[3 * s + 2]; float v = std::clamp((e - h) / (2 * w) + .5f, 0.f, 1.f); o[1 + s] = v * v * (3 - 2 * v); } } });
}
}
