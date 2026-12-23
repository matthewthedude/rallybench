// Rain on a height field: rivers cut valleys (stream power law, implicit after Braun and Willett 2013), slopes creep. Called by terrain.py through ctypes.
//   clang++ -O3 -march=native -shared -fPIC -std=c++17 -o erode.so erode.cpp
// Every step the ways down are weighed with new random numbers, or all brooks would run in the eight directions of the grid; catchments smaller than `least` m2 carry no brook.
// Water runs along a priority flood from the sea and the border inwards, so that no hollow stops it and one run through that order solves the whole grid.
#include <cmath>
#include <cstdint>
#include <queue>
#include <vector>
extern "C" void erode(double* z, const double* lift, const double* hard, const uint8_t* sea, int w, int h, double cell, double dt, int steps, double K, double m, double creep, double least, double* area) {
  const int n = w * h; const int ox[8] = {1, -1, 0, 0, 1, 1, -1, -1}, oy[8] = {0, 0, 1, -1, 1, -1, 1, -1}; const double diag = std::sqrt(2.0);
  std::vector<int> order(n), rec(n); std::vector<double> len(n), fill(n), t(n); std::vector<uint8_t> seen(n); uint32_t r32 = 2463534242u; auto rnd = [&]() { r32 ^= r32 << 13; r32 ^= r32 >> 17; r32 ^= r32 << 5; return r32 * 2.3283064365386963e-10; }; const double none = std::pow(least, m);
  for (int step = 0; step < steps; step++) {
    typedef std::pair<double, int> P; std::priority_queue<P, std::vector<P>, std::greater<P>> q; std::fill(seen.begin(), seen.end(), 0); int k = 0;
    for (int i = 0; i < n; i++) { const int x = i % w, y = i / w; if (sea[i] || !x || !y || x == w - 1 || y == h - 1) { seen[i] = 1; rec[i] = i; len[i] = 1; fill[i] = z[i]; q.push({z[i], i}); } }
    while (!q.empty()) { const auto [f, i] = q.top(); q.pop(); order[k++] = i; const int x = i % w, y = i / w; for (int a = 0; a < 8; a++) { const int X = x + ox[a], Y = y + oy[a]; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const int j = Y * w + X; if (seen[j]) continue; seen[j] = 1; fill[j] = std::max(z[j], f + 1e-5); rec[j] = i; len[j] = cell * (a > 3 ? diag : 1); q.push({fill[j], j}); } }
    // the steepest way down instead of the one the flood came from
    for (int i = 0; i < n; i++) { if (rec[i] == i) continue; const int x = i % w, y = i / w; double best = 0; for (int a = 0; a < 8; a++) { const int X = x + ox[a], Y = y + oy[a]; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const int j = Y * w + X; const double l = cell * (a > 3 ? diag : 1), s = (fill[i] - fill[j]) / l * (.45 + 1.1 * rnd()); if (s > best) { best = s; rec[i] = j; len[i] = l; } } }
    for (int i = 0; i < n; i++) area[i] = cell * cell;
    for (int j = n - 1; j >= 0; j--) { const int i = order[j]; if (rec[i] != i) area[rec[i]] += area[i]; }
    for (int j = 0; j < n; j++) { const int i = order[j]; if (rec[i] == i) continue; z[i] += lift[i] * dt; const double r = z[rec[i]]; if (z[i] <= r) continue; const double f = K * hard[i] * dt * std::max(0.0, std::pow(area[i], m) - none) / len[i]; z[i] = (z[i] + f * r) / (1 + f); }
    if (creep > 0) { for (int i = 0; i < n; i++) t[i] = z[i]; const double c = creep * dt / (cell * cell); for (int y = 1; y < h - 1; y++) for (int x = 1; x < w - 1; x++) { const int i = y * w + x; if (!sea[i]) z[i] = t[i] + c * (t[i - 1] + t[i + 1] + t[i - w] + t[i + w] - 4 * t[i]); } }
  }
}
