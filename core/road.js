// 賽道中心線：把一串控制點變成平滑的封閉曲線，再照「沿著賽道走了多遠」取樣。
// 純數學，不碰畫面（Node 測試也用）。卡丁車的模擬是在「拉直的賽道」上算的（x 是離中心線多遠、往前是 -z），
// 畫面才用這裡的 map() 把它彎回真正的賽道上。
// 方向的寫法跟毛孩的 yaw 一樣：th = 0 朝 +Z，前進方向 = (sin th, cos th)。k 是曲率（1 / 轉彎半徑），正的是往左彎。
const TAU = Math.PI * 2, hyp = Math.hypot;
const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

// pts：[[x, z], …] 控制點（封閉，最後一點會接回第一點）；step：取樣間距
export function makeRoad(pts, step = 0.5) {
  const n = pts.length, P = i => pts[((i % n) + n) % n], raw = [];
  // Catmull-Rom：曲線會通過每一個控制點
  for (let i = 0; i < n; i++) { const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2); for (let j = 0; j < 24; j++) { const t = j / 24, t2 = t * t, t3 = t2 * t; raw.push([0.5 * (2 * b[0] + (c[0] - a[0]) * t + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * t2 + (3 * b[0] - a[0] - 3 * c[0] + d[0]) * t3), 0.5 * (2 * b[1] + (c[1] - a[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 + (3 * b[1] - a[1] - 3 * c[1] + d[1]) * t3)]); } }
  const m = raw.length, acc = [0]; for (let i = 0; i < m; i++) { const a = raw[i], b = raw[(i + 1) % m]; acc.push(acc[i] + hyp(b[0] - a[0], b[1] - a[1])); }
  const L = acc[m], N = Math.max(8, Math.round(L / step)), ds = L / N, X = new Float64Array(N), Z = new Float64Array(N), TH = new Float64Array(N), KK = new Float64Array(N);
  for (let i = 0, j = 0; i < N; i++) { const s = i * ds; while (j < m - 1 && acc[j + 1] < s) j++; const a = raw[j], b = raw[(j + 1) % m], u = (s - acc[j]) / (acc[j + 1] - acc[j] || 1); X[i] = a[0] + (b[0] - a[0]) * u; Z[i] = a[1] + (b[1] - a[1]) * u; }
  for (let i = 0; i < N; i++) { const a = (i + N - 1) % N, b = (i + 1) % N; TH[i] = Math.atan2(X[b] - X[a], Z[b] - Z[a]); }
  for (let i = 0; i < N; i++) { const a = (i + N - 1) % N, b = (i + 1) % N; KK[i] = wrap(TH[b] - TH[a]) / (2 * ds); }
  for (let pass = 0; pass < 3; pass++) { const c = Float64Array.from(KK); for (let i = 0; i < N; i++) KK[i] = (c[(i + N - 1) % N] + 2 * c[i] + c[(i + 1) % N]) / 4; } // 曲率抹平一點，離心力才不會抖
  const road = {
    L, N, ds, X, Z, TH, K: KK,
    // 沿賽道 s 的地方：o.x o.z 位置、o.th 方向、o.k 曲率
    at(s, o = {}) { let f = (((s % L) + L) % L) / ds; const i = Math.floor(f) % N, j = (i + 1) % N, u = f - Math.floor(f); o.x = X[i] + (X[j] - X[i]) * u; o.z = Z[i] + (Z[j] - Z[i]) * u; o.th = TH[i] + wrap(TH[j] - TH[i]) * u; o.k = KK[i] + (KK[j] - KK[i]) * u; return o; },
    // 拉直的座標 (x, z) → 世界座標。x 往右為正；z 越小越前面（s = -z）。o.x o.z 位置、o.th 那裡賽道的方向
    map(x, z, o = {}) { road.at(-z, o); const c = Math.cos(o.th), s = Math.sin(o.th); o.x += -c * x; o.z += s * x; return o; },
    // 拉直座標裡的方向（yaw）→ 世界座標裡的方向。th 是那裡賽道的方向
    yaw: (yaw, th) => wrap(yaw + th - Math.PI),
    curve(s) { const f = (((s % L) + L) % L) / ds, i = Math.floor(f) % N, j = (i + 1) % N, u = f - Math.floor(f); return KK[i] + (KK[j] - KK[i]) * u; },
  };
  return road;
}
