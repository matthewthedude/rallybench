// Light of the stage by drawing. For every direction of the sky the whole stage is drawn from there as a map of depths (parallel projection), then every receiver looks up whether something stands between it and the sky.
// The plants are the real ones of the game, so a trunk, a wall and a tuft of grass throw their own shadow. Compiled by light.py:  clang++ -O3 -std=c++17 -shared -fPIC trace.cpp -o trace.so
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <thread>
#include <vector>
using i64 = int64_t; using Depth = std::atomic<float>;
static_assert(sizeof(Depth) == 4, "a depth is four bytes");

template <class F> static void par(i64 n, i64 step, F f) {
  std::atomic<i64> next{0}; int k = std::max(1u, std::thread::hardware_concurrency()); std::vector<std::thread> t;
  for (int i = 0; i < k; i++) t.emplace_back([&] { for (;;) { i64 a = next.fetch_add(step); if (a >= n) return; f(a, std::min(n, a + step)); } }); for (auto& q : t) q.join();
}
static inline uint32_t mix(uint32_t x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; return x ^ x >> 16; }
static inline float rnd(uint32_t a, uint32_t b) { return (mix(a * 0x9E3779B1u ^ mix(b + 0x632BE5ABu)) >> 8) * (1.f / 16777216.f); }

// one triangle: x, y in pixels, z = depth; the largest depth stays = what is nearest to the light
static inline void triangle(Depth* D, int W, int H, const float* a, const float* b, const float* c) {
  int x0 = (int)std::ceil(std::min({a[0], b[0], c[0]}) - .5f), x1 = (int)std::floor(std::max({a[0], b[0], c[0]}) - .5f); if (x0 > x1) return; int y0 = (int)std::ceil(std::min({a[1], b[1], c[1]}) - .5f), y1 = (int)std::floor(std::max({a[1], b[1], c[1]}) - .5f); if (y0 > y1) return;
  if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 >= W) x1 = W - 1; if (y1 >= H) y1 = H - 1; if (x0 > x1 || y0 > y1) return;
  float area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (std::fabs(area) < 1e-9f) return; float k = 1 / area;
  for (int y = y0; y <= y1; y++) { float py = y + .5f; Depth* row = D + (i64)y * W; for (int x = x0; x <= x1; x++) { float px = x + .5f, u = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) * k, v = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) * k, w = 1 - u - v; if (u < 0 || v < 0 || w < 0) continue;
    float z = u * a[2] + v * b[2] + w * c[2], old = row[x].load(std::memory_order_relaxed); while (z > old && !row[x].compare_exchange_weak(old, z, std::memory_order_relaxed)) {} } }
}
static inline void put(const double* B, const float* p, float* o) { for (int r = 0; r < 3; r++) o[r] = (float)(B[4 * r] * p[0] + B[4 * r + 1] * p[1] + B[4 * r + 2] * p[2] + B[4 * r + 3]); }

extern "C" {
void clear(float* D, i64 n) { par(n, 1 << 20, [&](i64 a, i64 b) { std::fill(D + a, D + b, -1e9f); }); }

// a mesh in world coordinates. B = rows of the 3 x 4 matrix world -> pixel x, pixel y, depth
void draw(const float* V, i64 nv, const int32_t* F, i64 nf, const double* B, float* D, int W, int H) {
  std::vector<float> P(nv * 3); par(nv, 1 << 15, [&](i64 a, i64 b) { for (i64 i = a; i < b; i++) put(B, V + 3 * i, &P[3 * i]); }); par(nf, 1 << 13, [&](i64 a, i64 b) { for (i64 i = a; i < b; i++) triangle((Depth*)D, W, H, &P[3 * F[3 * i]], &P[3 * F[3 * i + 1]], &P[3 * F[3 * i + 2]]); });
}

// many copies of a few shapes. shapes: first vertex, vertices, first triangle, triangles; M: 3 x 4 matrices shape -> world
void draw_many(const float* V, const int32_t* F, const i64* shapes, const int32_t* which, const float* M, i64 n, const double* B, float* D, int W, int H) {
  par(n, 64, [&](i64 a, i64 b) { std::vector<float> P; for (i64 i = a; i < b; i++) { const i64* s = shapes + 4 * which[i]; const float* m = M + 12 * i; double q[12]; for (int r = 0; r < 3; r++) for (int c = 0; c < 4; c++) q[4 * r + c] = B[4 * r] * m[c] + B[4 * r + 1] * m[4 + c] + B[4 * r + 2] * m[8 + c] + (c == 3 ? B[4 * r + 3] : 0);
    P.resize(s[1] * 3); for (i64 k = 0; k < s[1]; k++) put(q, V + 3 * (s[0] + k), &P[3 * k]); const int32_t* f = F + 3 * s[2]; for (i64 k = 0; k < s[3]; k++) triangle((Depth*)D, W, H, &P[3 * f[3 * k]], &P[3 * f[3 * k + 1]], &P[3 * f[3 * k + 2]]); } });
}

// Light from one direction for receivers with places P (n, 3). N: normals (n, 3), or null: six sides +x -x +y -y +z -z. maps: ground, large things, houses, small plants (null = not asked).
// L: light of this direction x weight, for each of `sets` skies: 3 numbers of the open sky, 3 of far hills. out per receiver and side: sets x 3 light, then shares of the light's weight that ground, things, houses and houses in the sun take.
void gather(const float* P, const float* N, i64 n, const double* B, const float* const* maps, const float* bias, int W, int H, const float* dir, float weight, const float* L, int sets, const float* horizon, const float* hs, int ns, int nd, int naz, float sunny, uint32_t seed, float* out) {
  int sides = N ? 1 : 6, w = sets * 3 + 4; float el = dir[2] / std::max(1e-6f, std::hypot(dir[0], dir[1])), az = std::atan2(dir[0], dir[1]) / 6.2831853f; az = (az - std::floor(az)) * naz;
  par(n, 1 << 14, [&](i64 a, i64 b) { for (i64 i = a; i < b; i++) {
    const float* p = P + 3 * i; float c[6]; bool any = false; if (N) { c[0] = N[3 * i] * dir[0] + N[3 * i + 1] * dir[1] + N[3 * i + 2] * dir[2]; any = c[0] > 0; } else { for (int k = 0; k < 3; k++) { c[2 * k] = dir[k]; c[2 * k + 1] = -dir[k]; } any = true; } if (!any) continue;
    float q[3]; put(B, p, q); int x = (int)std::floor(q[0]), y = (int)std::floor(q[1]), code = 0;
    if (x >= 0 && y >= 0 && x < W && y < H) { i64 j = (i64)y * W + x; if (maps[2] && maps[2][j] > q[2] + bias[2]) code = 3; else if (maps[1] && maps[1][j] > q[2] + bias[1]) code = 2; else if (maps[3] && maps[3][j] > q[2] + bias[3]) code = 2; else if (maps[0] && maps[0][j] > q[2] + bias[0]) code = 1; }
    if (!code) { float r0 = rnd((uint32_t)i, seed), r1 = rnd((uint32_t)i, seed + 77u), r2 = rnd((uint32_t)i, seed + 154u); int s = std::clamp((int)(hs[2 * i] + r0), 0, ns - 1), d = std::clamp((int)(hs[2 * i + 1] + r1), 0, nd - 1), z = (int)(az + r2) % naz; if (el < horizon[((i64)s * nd + d) * naz + z]) code = 4; }
    float* o = out + i * sides * w; for (int k = 0; k < sides; k++, o += w) { float t = c[k] * weight; if (t <= 0) continue; if (code == 0 || code == 4) { for (int e = 0; e < sets; e++) for (int m = 0; m < 3; m++) o[3 * e + m] += t * L[6 * e + (code ? 3 : 0) + m]; } else { o[3 * sets + code - 1] += t; if (code == 3) o[3 * sets + 3] += t * sunny; } } } });
}

// 1 = the light comes through. For the sun: many places per value, moved inside of their cell by (du, da, dk) metres; out is a sum
void seen(const float* P, i64 n, const double* B, const float* const* maps, const float* bias, int W, int H, float* out) {
  par(n, 1 << 14, [&](i64 a, i64 b) { for (i64 i = a; i < b; i++) { float q[3]; put(B, P + 3 * i, q); int x = (int)std::floor(q[0]), y = (int)std::floor(q[1]); bool hit = false; if (x >= 0 && y >= 0 && x < W && y < H) { i64 j = (i64)y * W + x; for (int m = 0; m < 4 && !hit; m++) hit = maps[m] && maps[m][j] > q[2] + bias[m]; } if (!hit) out[i] += 1; } });
}

// tangent of the horizon's height for every node (x, y, z) and direction, from two height maps with a common law: rows = y. Places below the sea count as sea
struct Map { const float* z; float x0, y0, cell; int w, h; };
static inline bool at(const Map& m, float x, float y, float& z) { float u = (x - m.x0) / m.cell, v = (y - m.y0) / m.cell; if (!(u >= 0 && v >= 0 && u < m.w - 1.001f && v < m.h - 1.001f)) return false; int i = (int)u, j = (int)v; u -= i; v -= j; const float* p = m.z + (i64)j * m.w + i; z = (p[0] * (1 - u) + p[1] * u) * (1 - v) + (p[m.w] * (1 - u) + p[m.w + 1] * u) * v; return true; }
void skyline(const float* nodes, i64 n, int naz, const float* near_, const float* na, int nw, int nh, const float* far_, const float* fa, int fw, int fh, float r0, float* out) {
  Map A{near_, na[0], na[1], na[2], nw, nh}, C{far_, fa[0], fa[1], fa[2], fw, fh};
  par(n, 4, [&](i64 a, i64 b) { for (i64 i = a; i < b; i++) for (int k = 0; k < naz; k++) { float t = 6.2831853f * k / naz, dx = std::sin(t), dy = std::cos(t), top = -1; const float* p = nodes + 3 * i; for (float r = r0; r < 12000; r *= 1.02f) { float z, x = p[0] + dx * r, y = p[1] + dy * r; if (!at(A, x, y, z) && !at(C, x, y, z)) break; top = std::max(top, (std::max(z, 0.f) - p[2]) / r); } out[i * naz + k] = top; } });
}
}
