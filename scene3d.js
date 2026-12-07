/* Soncare 3D: 추천 옷을 입은 7세 아이와 돌 아기를 three.js(r128)로 그리고,
   옷마다 엑셀 데이터 레이블처럼 설명선과 이름표를 달아요. */
(function () {
  const T = window.THREE;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fallback = {
    update(el, d) {
      el.dataset.sky = d.kind;
      el.innerHTML = `<div class="no3d"><b>3D 그림을 불러오지 못했어요</b>${[...d.kidLabels, ...d.babyLabels].map(l => `<span>${esc(l.t)}</span>`).join('')}</div>`;
    }
  };
  window.Soncare3D = fallback;
  if (!T) return;
  try { const c = document.createElement('canvas'); if (!(c.getContext('webgl2') || c.getContext('webgl'))) return; } catch (e) { return; }

  const PI = Math.PI;
  const lin = h => new T.Color(h).convertSRGBToLinear();
  const matCache = {};
  function M(hex, o = {}) {
    const key = hex + JSON.stringify(o);
    if (matCache[key]) return matCache[key];
    const base = { color: lin(hex), roughness: o.r ?? 0.8, metalness: 0, side: o.side ?? T.FrontSide };
    if (o.op != null) Object.assign(base, { transparent: true, opacity: o.op, depthWrite: false });
    if (o.em) base.emissive = lin(o.em);
    if (o.flat) base.flatShading = true;
    const m = o.cc ? new T.MeshPhysicalMaterial({ ...base, clearcoat: o.cc, clearcoatRoughness: 0.2 }) : new T.MeshStandardMaterial(base);
    return (matCache[key] = m);
  }
  function capsule(r, len, seg = 24) {
    const p = [];
    for (let i = 0; i <= 8; i++) { const a = -PI / 2 + (i / 8) * (PI / 2); p.push(new T.Vector2(Math.max(r * Math.cos(a), 1e-4), -len / 2 + r * Math.sin(a))); }
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * (PI / 2); p.push(new T.Vector2(Math.max(r * Math.cos(a), 1e-4), len / 2 + r * Math.sin(a))); }
    return new T.LatheGeometry(p, seg);
  }
  const sph = (r, ws = 32, hs = 24, ps = 0, pl = 2 * PI, ts = 0, tl = PI) => new T.SphereGeometry(r, ws, hs, ps, pl, ts, tl);
  function mk(geo, mat, x = 0, y = 0, z = 0, parent, sc) {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (sc) m.scale.set(sc[0], sc[1], sc[2]);
    m.castShadow = true; m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  }
  /* 머리 표면에 붙는 얼굴 부품 */
  function onHead(parent, c, r, dir, geo, mat, sc) {
    const d = new T.Vector3(...dir).normalize();
    const m = mk(geo, mat, c.x + d.x * r, c.y + d.y * r, c.z + d.z * r, parent, sc);
    m.lookAt(c.x + d.x * (r + 1), c.y + d.y * (r + 1), c.z + d.z * (r + 1));
    m.castShadow = false;
    return m;
  }
  function eyes(g, c, r, size, spread, lift) {
    for (const s of [-1, 1]) {
      const dir = [s * spread, lift, 0.94];
      onHead(g, c, r * 0.99, dir, sph(size, 24, 16), M('#17110d', { r: 0.15 }), [1, 1.12, 0.45]);
      const d = new T.Vector3(...dir).normalize();
      mk(sph(size * 0.3, 12, 8), M('#ffffff', { em: '#ffffff', r: 0.2 }), c.x + d.x * r + s * -0.02 + 0.025, c.y + d.y * r + size * 0.4, c.z + d.z * r + 0.05, g).castShadow = false;
      onHead(g, c, r * 1.005, [dir[0], dir[1] + 0.06, dir[2]], new T.TorusGeometry(size * 1.15, 0.012, 6, 18, PI), M('#4a3226', { r: 0.6 }));
    }
  }
  function cheeks(g, c, r, spread) {
    for (const s of [-1, 1]) onHead(g, c, r * 0.985, [s * spread, -0.32, 0.8], sph(r * 0.19, 16, 12), M('#ff8f8f', { op: 0.32 }), [1, 0.72, 0.12]);
  }
  function quilt(parent, x, y0, y1, n, r, sz, mat, grow = 0) {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1);
      const y = y0 + (y1 - y0) * t, rr = r + grow * (1 - t);
      mk(sph(rr, 32, 16), mat, x, y, 0, parent, [1, ((y1 - y0) / n) / rr * 0.62 + 0.04, sz]);
    }
  }

  /* ---------- 매끈한 몸을 만드는 도구 ---------- */
  /* 키 포인트 사이를 부드럽게 잇는 보간(Catmull-Rom) */
  function interp(keys, y) {
    const n = keys.length;
    if (y <= keys[0][0]) return keys[0][1];
    if (y >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (keys[i + 1][0] < y) i++;
    const p0 = keys[Math.max(0, i - 1)][1], p1 = keys[i][1], p2 = keys[i + 1][1], p3 = keys[Math.min(n - 1, i + 2)][1];
    const t = (y - keys[i][0]) / (keys[i + 1][0] - keys[i][0]);
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  }
  /* 링(타원)을 이어 붙여 하나의 매끈한 면으로 */
  function stripGeo(rings, R = 40, flip = false, capStart = false, capEnd = false) {
    const pos = [], uv = [], idx = [], n = rings.length;
    rings.forEach((g, i) => {
      for (let j = 0; j <= R; j++) {
        const th = j / R * 2 * PI, ca = Math.cos(th), sa = Math.sin(th);
        pos.push(g.c.x + g.u.x * g.a * ca + g.v.x * g.b * sa, g.c.y + g.u.y * g.a * ca + g.v.y * g.b * sa, g.c.z + g.u.z * g.a * ca + g.v.z * g.b * sa);
        uv.push(j / R * 4, i / (n - 1) * 4);
      }
    });
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < R; j++) {
      const a = i * (R + 1) + j, b = a + R + 1;
      if (flip) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const cap = (i, down) => {
      const c = rings[i].c, ci = pos.length / 3; pos.push(c.x, c.y, c.z); uv.push(0.5, 0.5);
      for (let j = 0; j < R; j++) { const a = i * (R + 1) + j; if (down !== flip) idx.push(ci, a + 1, a); else idx.push(ci, a, a + 1); }
    };
    if (capStart) cap(0, true);
    if (capEnd) cap(n - 1, false);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    return geo;
  }
  const X = new T.Vector3(1, 0, 0), Z = new T.Vector3(0, 0, 1);
  /* 몸통: 높이별 반지름(keys)으로 돌린 타원 단면. off = 옷 두께, puff = 누빔 */
  function torsoGeo(keys, y0, y1, zf, off = 0, o = {}) {
    const rings = [], steps = Math.max(8, Math.round((y1 - y0) / 0.03));
    for (let i = 0; i <= steps; i++) {
      const y = y0 + (y1 - y0) * i / steps;
      let r = interp(keys, y) + off + (o.flare ? o.flare * Math.pow(Math.max(0, (o.flareTop - y) / (o.flareTop - y0)), 1.4) : 0);
      if (o.puff) r += o.puff * Math.pow(Math.abs(Math.sin(PI * (y - y0) / o.period)), 0.55);
      rings.push({ c: new T.Vector3(0, y, 0), u: X, v: Z, a: Math.max(r, 0.002), b: Math.max(r * zf + off * 0.9, 0.002) });
    }
    return stripGeo(rings, 48, false, !!o.capStart, !!o.capEnd);
  }
  /* 팔다리: 곡선을 따라 굵기가 변하는 관(어깨·팔꿈치·무릎에서 자연스럽게 가늘어짐) */
  function limb(points, rKeys) {
    const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)), false, 'centripetal');
    const N = 64, fr = curve.computeFrenetFrames(N, false);
    return { curve, N, fr, rKeys, len: curve.getLength() };
  }
  function limbGeo(L, t0 = 0, t1 = 1, off = 0, o = {}) {
    const rings = [], k0 = Math.round(t0 * L.N), k1 = Math.round(t1 * L.N);
    for (let k = k0; k <= k1; k++) {
      const t = k / L.N;
      let r = interp(L.rKeys, t) + off;
      if (o.puff) r += o.puff * Math.pow(Math.abs(Math.sin(PI * t * L.len / o.period)), 0.55);
      rings.push({ c: L.curve.getPointAt(t), u: L.fr.normals[k], v: L.fr.binormals[k], a: r, b: r });
    }
    return stripGeo(rings, 28, true);
  }
  const at = (L, t) => L.curve.getPointAt(t);
  const tan = (L, t) => L.curve.getTangentAt(t);
  /* 원단 질감(아주 미세한 요철) */
  let fabricTex = null;
  function fabric() {
    if (fabricTex) return fabricTex;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), d = x.createImageData(128, 128);
    for (let i = 0; i < d.data.length; i += 4) { const p = i / 4, u = p % 128, v = (p / 128) | 0; const n = 128 + 40 * Math.sin(u * 1.6) * Math.sin(v * 1.6) + (Math.random() - 0.5) * 70; d.data[i] = d.data[i + 1] = d.data[i + 2] = n; d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0);
    fabricTex = new T.CanvasTexture(c); fabricTex.wrapS = fabricTex.wrapT = T.RepeatWrapping; fabricTex.repeat.set(3, 3);
    return fabricTex;
  }
  function cloth(hex, o = {}) {
    const key = 'cloth' + hex + JSON.stringify(o);
    if (matCache[key]) return matCache[key];
    const base = { color: lin(hex), roughness: o.r ?? 0.85, metalness: 0, side: T.DoubleSide, bumpMap: fabric(), bumpScale: o.bump ?? 0.012 };
    return (matCache[key] = o.cc ? new T.MeshPhysicalMaterial({ ...base, clearcoat: o.cc, clearcoatRoughness: 0.25 }) : new T.MeshStandardMaterial(base));
  }
  function hand(g, L, mat, mitt) {
    const p = at(L, 1), d = tan(L, 1);
    const h = mk(sph(mitt ? 0.115 : 0.085, 24, 16), mat, p.x + d.x * 0.08, p.y + d.y * 0.08, p.z + d.z * 0.08, g, mitt ? [0.95, 1.15, 0.75] : [0.85, 1.25, 0.55]);
    h.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d);
    if (!mitt) mk(sph(0.032, 12, 8), mat, p.x + d.x * 0.05, p.y + d.y * 0.05, p.z + d.z * 0.05 + 0.055, g);
    return h;
  }

  /* ---------- 7세 아이 (실제 비율에 가깝게: 약 4.5등신) ---------- */
  const KID_TORSO = [[2.02, 0.06], [2.1, 0.3], [2.22, 0.39], [2.4, 0.415], [2.65, 0.375], [2.95, 0.4], [3.22, 0.42], [3.4, 0.395], [3.52, 0.31], [3.61, 0.17], [3.7, 0.125], [4.0, 0.125]];
  const KID_ZF = 0.7;
  /* 겉옷은 엉덩이 아래로도 다리를 감싸며 내려가요 */
  const KID_COAT = [[0.8, 0.43], [1.6, 0.43], [2.1, 0.42], [2.4, 0.415], [2.65, 0.375], [2.95, 0.4], [3.22, 0.42], [3.4, 0.395], [3.52, 0.31], [3.61, 0.17], [3.7, 0.125], [4.0, 0.125]];
  const ARM_R = [[0, 0.125], [0.1, 0.138], [0.28, 0.118], [0.5, 0.092], [0.6, 0.098], [0.86, 0.085], [1, 0.075]];
  const LEG_R = [[0, 0.18], [0.14, 0.19], [0.36, 0.16], [0.54, 0.112], [0.64, 0.128], [0.86, 0.095], [1, 0.082]];
  function buildKid(g, p, A) {
    const skin = M('#f7cfb3', { r: 0.6 }), hairM = M('#1a120d', { r: 0.42, side: T.DoubleSide });
    const topM = cloth(p.top, { r: p.topStyle === 'knit' ? 1 : 0.88, bump: p.topStyle === 'knit' ? 0.03 : 0.012 });
    const botM = cloth(p.bottom, { r: 0.9, bump: 0.018 });
    const isPad = ['pad', 'light', 'long'].includes(p.outer), hasOuter = p.outer && p.outer !== 'none';
    const outM = p.outer === 'rain' ? cloth('#ffc52e', { r: 0.3, cc: 0.7, bump: 0.002 }) : cloth(p.outerC || '#f28b6b', { r: p.outer === 'light' ? 0.32 : p.outer === 'wind' ? 0.4 : 0.55, bump: isPad ? 0.004 : 0.008 });
    const long = p.outer === 'long' || p.outer === 'rain';
    /* 팔다리 뼈대(곡선) */
    const arms = {}, legs = {};
    for (const s of [-1, 1]) {
      const umb = s === 1 && p.umb;
      arms[s] = limb(umb
        ? [[s * 0.24, 3.46, 0], [s * 0.42, 3.42, 0], [s * 0.52, 3.08, 0.02], [s * 0.56, 2.76, 0.08], [s * 0.58, 2.66, 0.34], [s * 0.6, 2.64, 0.58]]
        : [[s * 0.24, 3.46, 0], [s * 0.42, 3.42, 0], [s * 0.52, 3.05, -0.02], [s * 0.57, 2.66, -0.03], [s * 0.6, 2.3, 0.03], [s * 0.6, 2.0, 0.07]], ARM_R);
      legs[s] = limb([[s * 0.18, 2.32, 0], [s * 0.2, 2.02, 0], [s * 0.205, 1.6, 0.01], [s * 0.2, 1.2, 0.04], [s * 0.195, 0.75, 0.0], [s * 0.19, 0.3, -0.01]], LEG_R);
    }
    /* 몸(피부): 몸통·목·팔다리가 하나로 이어짐 */
    mk(torsoGeo(KID_TORSO, 2.02, 4.0, KID_ZF, 0, { capStart: true }), skin, 0, 0, 0, g);
    for (const s of [-1, 1]) { mk(limbGeo(arms[s]), skin, 0, 0, 0, g); mk(limbGeo(legs[s]), skin, 0, 0, 0, g); }
    /* 바지 */
    mk(torsoGeo(KID_TORSO, 2.04, 2.72, KID_ZF, 0.025, { capStart: true }), botM, 0, 0, 0, g);
    for (const s of [-1, 1]) mk(limbGeo(legs[s], 0, p.pants === 'long' ? 0.97 : 0.44, 0.028), botM, 0, 0, 0, g);
    /* 신발 */
    for (const s of [-1, 1]) {
      const x = s * 0.19;
      if (p.shoes === 'boots') {
        const bm = p.umb ? cloth('#ffb703', { r: 0.25, cc: 0.8, bump: 0.002 }) : cloth('#7a4e34', { r: 0.7 });
        mk(new T.CylinderGeometry(0.14, 0.15, 0.62, 28), bm, x, 0.34, 0, g);
        mk(sph(0.16, 24, 16), bm, x, 0.1, 0.07, g, [0.95, 0.6, 1.35]);
        if (!p.umb) mk(new T.TorusGeometry(0.14, 0.045, 10, 24), M('#f3e6d4', { r: 1 }), x, 0.64, 0, g).rotation.x = PI / 2;
      } else if (p.shoes === 'sandal') {
        mk(sph(0.13, 20, 12), skin, x, 0.08, 0.06, g, [0.85, 0.55, 1.35]);
        mk(sph(0.16, 24, 12), M('#c98a5e', { r: 0.8 }), x, 0.02, 0.06, g, [0.95, 0.18, 1.45]);
        mk(new T.TorusGeometry(0.11, 0.025, 8, 20, PI), M('#d9744f'), x, 0.06, 0.11, g);
      } else {
        mk(sph(0.16, 28, 16), cloth('#fbfaf7', { r: 0.6 }), x, 0.1, 0.06, g, [0.92, 0.62, 1.4]);
        mk(sph(0.17, 28, 12), M('#f2643f', { r: 0.7 }), x, 0.035, 0.06, g, [0.96, 0.22, 1.44]);
      }
    }
    /* 상의 */
    mk(torsoGeo(KID_TORSO, p.topStyle === 'tee' ? 2.42 : 2.36, 3.66, KID_ZF, 0.04), topM, 0, 0, 0, g);
    const slv = p.sleeve === 'long' ? 0.93 : 0.32;
    for (const s of [-1, 1]) {
      mk(limbGeo(arms[s], 0, slv, 0.035), topM, 0, 0, 0, g);
      if (p.topStyle === 'sweat' || p.topStyle === 'hoodie') {
        const c = at(arms[s], slv), d = tan(arms[s], slv);
        const cuff = mk(new T.TorusGeometry(interp(ARM_R, slv) + 0.03, 0.022, 8, 20), topM, c.x, c.y, c.z, g);
        cuff.quaternion.setFromUnitVectors(Z, d);
      }
    }
    mk(new T.TorusGeometry(0.155, 0.03, 10, 28), topM, 0, 3.63, 0, g, [1, 0.8, 1]).rotation.x = PI / 2;
    if (p.topStyle === 'hoodie' && !hasOuter) {
      mk(sph(0.38, 28, 14, 0, 2 * PI, 0, PI / 2), topM, 0, 3.55, -0.24, g, [1.05, 0.62, 0.8]).rotation.x = -0.55;
      mk(sph(0.22, 20, 10), topM, 0, 2.62, 0.3, g, [1.15, 0.6, 0.25]);
    }
    if (p.topStyle === 'knit') for (let i = 0; i < 4; i++) mk(sph(0.026, 10, 8), M('#f4e2c8', { r: 0.4 }), 0, 3.42 - i * 0.24, 0.33, g);
    /* 손 */
    const hands = {};
    for (const s of [-1, 1]) hands[s] = hand(g, arms[s], p.mitt ? cloth('#5bb5a2', { r: 1, bump: 0.03 }) : skin, p.mitt);
    /* 겉옷 */
    if (hasOuter) {
      const cfg = {
        wind: { y0: 2.3, off: 0.075 }, jacket: { y0: 2.25, off: 0.085 },
        pad: { y0: 2.18, off: 0.12, puff: 0.04, period: 0.2 }, light: { y0: 2.25, off: 0.08, puff: 0.022, period: 0.15 },
        long: { y0: 0.95, off: 0.12, puff: 0.04, period: 0.22, flare: 0.13, flareTop: 2.4 },
        rain: { y0: 1.2, off: 0.1, flare: 0.16, flareTop: 2.6 }
      }[p.outer];
      mk(torsoGeo(KID_COAT, cfg.y0, 3.66, KID_ZF, cfg.off, cfg), outM, 0, 0, 0, g);
      for (const s of [-1, 1]) mk(limbGeo(arms[s], 0, 0.95, cfg.off * 0.85, { puff: cfg.puff ? cfg.puff * 0.8 : 0, period: cfg.period }), outM, 0, 0, 0, g);
      mk(new T.CylinderGeometry(0.2, 0.235, p.outer === 'rain' ? 0.08 : 0.2, 28, 1, true), outM, 0, 3.7, 0, g);
      if (p.outer !== 'rain') mk(new T.BoxGeometry(0.022, 3.66 - cfg.y0, 0.015), M('#2f2f2f', { r: 0.4 }), 0, (3.66 + cfg.y0) / 2, interp(KID_TORSO, 2.9) * KID_ZF + cfg.off * 0.9 + (cfg.puff || 0) * 0.6 + 0.01, g);
      if (p.outer === 'jacket') {
        mk(sph(0.4, 28, 14, 0, 2 * PI, 0, PI / 2), outM, 0, 3.56, -0.27, g, [1.05, 0.62, 0.8]).rotation.x = -0.55;
        for (const s of [-1, 1]) mk(new T.BoxGeometry(0.2, 0.16, 0.02), M('#000000', { op: 0.13 }), s * 0.2, 2.5, 0.37, g);
      }
      if (p.outer === 'rain') for (let i = 0; i < 4; i++) mk(sph(0.034, 12, 8), M('#ffffff', { r: 0.3 }), 0.09, 3.4 - i * 0.36, interp(KID_TORSO, 3.4 - i * 0.36) * KID_ZF + 0.1 + (i > 1 ? 0.04 * (i - 1) : 0), g);
    }
    /* 머리 */
    const hr = 0.6, hc = new T.Vector3(0, 4.3, 0.02);
    mk(sph(hr, 48, 32), skin, hc.x, hc.y, hc.z, g, [1, 1.04, 0.97]);
    for (const s of [-1, 1]) mk(sph(0.14, 16, 12), skin, s * hr * 0.97, hc.y - 0.05, 0, g, [0.42, 1, 0.72]);
    const H = hr / 0.85;
    mk(sph(0.935 * H, 48, 32, PI / 2 + 1.0, 2 * PI - 2.0, 0, 1.66), hairM, hc.x, hc.y, hc.z, g, [1, 1.04, 1]);
    mk(sph(0.95 * H, 48, 24, PI / 2 - 1.05, 2.1, 0, 1.3), hairM, hc.x, hc.y, hc.z, g, [1, 1.04, 1]);
    const lip = mk(new T.TorusGeometry(0.95 * H * Math.sin(1.3), 0.04, 10, 40, 2.1), hairM, hc.x, hc.y + 0.95 * H * Math.cos(1.3) * 1.04 - 0.01, hc.z, g);
    lip.rotation.set(PI / 2, 0, PI / 2 - 1.05); lip.castShadow = false;
    eyes(g, hc, hr, 0.075, 0.33, -0.08);
    onHead(g, hc, hr * 0.99, [0, -0.25, 0.97], sph(0.05, 16, 12), M('#efb592', { r: 0.6 }), [1, 0.85, 0.75]);
    onHead(g, hc, hr * 0.985, [0, -0.47, 0.88], sph(0.06, 20, 12), M('#de7f77', { r: 0.4 }), [1.35, 0.55, 0.4]);
    cheeks(g, hc, hr, 0.52);
    if (p.mask) {
      const mm = cloth('#fbfbf8', { r: 0.95, bump: 0.02 });
      mk(sph(hr * 1.035, 40, 20, PI / 2 - 0.95, 1.9, 1.72, 0.72), mm, hc.x, hc.y, hc.z, g, [1, 1.04, 0.99]);
      for (const sd of [-1, 1]) { const loop = mk(new T.TorusGeometry(0.13, 0.008, 6, 20, PI * 1.2), mm, sd * hr * 0.93, hc.y - 0.12, -0.02, g); loop.rotation.set(0, sd * PI / 2, PI * 0.7); }
    }
    /* 모자·목도리 */
    if (p.outer === 'rain') mk(sph(1.0 * H, 40, 24, PI / 2 + 0.85, 2 * PI - 1.7, 0, 1.95), outM, hc.x, hc.y + 0.02, hc.z - 0.02, g);
    if (p.hat === 'beanie') {
      mk(sph(0.985 * H, 40, 20, 0, 2 * PI, 0, 1.12), cloth('#7cc4a4', { r: 1, bump: 0.04 }), hc.x, hc.y, hc.z, g, [1, 1.04, 1]);
      mk(new T.TorusGeometry(0.89 * H, 0.075, 12, 40), cloth('#5bb5a2', { r: 1, bump: 0.04 }), hc.x, hc.y + 0.42 * H * 1.04, hc.z, g).rotation.x = PI / 2;
      mk(sph(0.15, 20, 14), cloth('#fdfbf6', { r: 1, bump: 0.05 }), hc.x, hc.y + 1.06 * H * 1.04, hc.z, g);
    } else if (p.hat === 'sun') {
      mk(new T.CylinderGeometry(1.4 * H, 1.4 * H, 0.03, 48), cloth('#fff0c2', { r: 0.9 }), hc.x, hc.y + 0.46 * H, hc.z, g);
      mk(sph(0.97 * H, 40, 20, 0, 2 * PI, 0, 1.15), cloth('#fff0c2', { r: 0.9 }), hc.x, hc.y, hc.z, g, [1, 1.04, 1]);
      mk(new T.TorusGeometry(0.89 * H, 0.04, 8, 40), M('#ff9f7a'), hc.x, hc.y + 0.47 * H, hc.z, g).rotation.x = PI / 2;
    } else if (p.hat === 'cap') {
      mk(sph(0.97 * H, 40, 20, 0, 2 * PI, 0, 1.15), cloth('#ff7a59', { r: 0.8 }), hc.x, hc.y, hc.z, g, [1, 1.04, 1]);
      mk(sph(0.6 * H, 24, 12), M('#e9604a', { r: 0.8 }), hc.x, hc.y + 0.44 * H, hc.z + 0.78 * H, g, [1, 0.07, 0.75]);
    }
    if (p.scarf) {
      const sc = cloth('#ffcf4d', { r: 1, bump: 0.04 });
      mk(new T.TorusGeometry(0.235, 0.085, 12, 28), sc, 0, 3.66, 0.01, g, [1, 1, 0.85]).rotation.x = PI / 2;
      mk(new T.BoxGeometry(0.16, 0.48, 0.06), sc, 0.15, 3.38, 0.36, g).rotation.z = 0.1;
    }
    /* 우산 */
    let umbTop = null;
    if (p.umb) {
      const hp = at(arms[1], 1).add(new T.Vector3(0, 0, 0.08));
      const top = new T.Vector3(hp.x + 0.15, 6.05, hp.z - 0.35);
      const mid = hp.clone().add(top).multiplyScalar(0.5);
      const shaft = mk(new T.CylinderGeometry(0.02, 0.02, hp.distanceTo(top), 8), M('#6b4330', { r: 0.5 }), mid.x, mid.y, mid.z, g);
      shaft.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), top.clone().sub(hp).normalize());
      const can = mk(sph(1.15, 10, 6, 0, 2 * PI, 0, 0.95), M('#ff7a59', { r: 0.55, side: T.DoubleSide, flat: true }), top.x, top.y - 0.95, top.z, g);
      can.rotation.z = -0.1;
      umbTop = new T.Vector3(top.x + 0.8, top.y - 0.42, top.z);
    }
    /* 이름표 기준점 */
    A.hat = new T.Vector3(0.42, hc.y + 0.6, 0.25);
    A.scarf = new T.Vector3(0.22, 3.66, 0.3);
    A.top = hasOuter ? new T.Vector3(0.1, 3.66, 0.2) : new T.Vector3(0.28, 3.0, 0.32);
    A.outer = new T.Vector3(0.34, 2.9, 0.38);
    A.rain = A.outer;
    A.inner = at(arms[1], 0.45).add(new T.Vector3(0.12, 0, 0.05));
    A.mitt = hands[1].position.clone().add(new T.Vector3(0.08, 0, 0.06));
    A.bottom = long ? new T.Vector3(0.24, 0.75, 0.14) : new T.Vector3(0.26, 1.75, 0.18);
    A.shoes = new T.Vector3(0.24, 0.12, 0.28);
    A.mask = new T.Vector3(0.3, hc.y - 0.3, 0.45);
    A.umb = umbTop || A.hat;
  }

  /* ---------- 돌 아기 (앉은 자세) ---------- */
  const SUIT = ['#fff3c4', '#ffe0d0', '#ffd6e2', '#d9ecff', '#ffe7a8', '#c9ead9', '#ff9e86', '#f08a6e'];
  const BABY_TORSO = [[0.12, 0.05], [0.18, 0.3], [0.3, 0.4], [0.48, 0.41], [0.7, 0.37], [0.88, 0.33], [0.98, 0.25], [1.05, 0.12], [1.12, 0.1], [1.3, 0.1]];
  const BABY_ZF = 0.85;
  const BARM_R = [[0, 0.095], [0.15, 0.1], [0.5, 0.078], [0.75, 0.08], [1, 0.065]];
  const BLEG_R = [[0, 0.14], [0.3, 0.13], [0.55, 0.1], [0.75, 0.105], [1, 0.08]];
  function buildBaby(g, b, A) {
    const bi = b.bi, skin = M('#f6d4bc', { r: 0.6 }), hairM = M('#2a1d15', { r: 0.5, side: T.DoubleSide });
    const suit = cloth(SUIT[bi], { r: bi === 5 ? 1 : bi >= 6 ? 0.5 : 0.88, bump: bi === 5 ? 0.04 : bi >= 6 ? 0.004 : 0.012 });
    const puffy = bi >= 6, suitFull = bi >= 5;
    const arms = {}, legs = {};
    for (const s of [-1, 1]) {
      arms[s] = limb([[s * 0.14, 0.98, 0], [s * 0.3, 0.95, 0], [s * 0.4, 0.75, 0.06], [s * 0.42, 0.58, 0.16], [s * 0.38, 0.48, 0.3]], BARM_R);
      legs[s] = limb([[s * 0.13, 0.32, 0], [s * 0.18, 0.22, 0.2], [s * 0.21, 0.17, 0.42], [s * 0.22, 0.17, 0.58]], BLEG_R);
    }
    mk(torsoGeo(BABY_TORSO, 0.12, 1.3, BABY_ZF, 0, { capStart: true }), skin, 0, 0, 0, g);
    for (const s of [-1, 1]) { mk(limbGeo(arms[s]), skin, 0, 0, 0, g); mk(limbGeo(legs[s]), skin, 0, 0, 0, g); }
    /* 옷 */
    const pz = puffy ? { puff: 0.035, period: 0.16 } : {};
    const off = puffy ? 0.1 : bi === 5 ? 0.06 : 0.03;
    mk(torsoGeo(BABY_TORSO, 0.13, 1.08, BABY_ZF, off, { capStart: true, ...pz }), suit, 0, 0, 0, g);
    for (const s of [-1, 1]) {
      mk(limbGeo(arms[s], 0, bi < 2 ? 0.3 : 0.93, off * 0.8, pz), suit, 0, 0, 0, g);
      if (bi === 0) mk(limbGeo(legs[s], 0, 0.18, 0.03), suit, 0, 0, 0, g);
      else mk(limbGeo(legs[s], 0, bi === 1 ? 0.62 : 0.95, suitFull ? off * 0.8 : 0.025, {}), bi < 5 ? cloth(bi === 1 ? '#f7c9b6' : SUIT[bi], { r: 0.9 }) : suit, 0, 0, 0, g);
      const f = at(legs[s], 1), d = tan(legs[s], 1);
      mk(sph(0.11, 20, 14), bi === 0 ? skin : suitFull ? suit : cloth('#ffffff', { r: 0.9, bump: 0.02 }), f.x + d.x * 0.05, f.y + 0.02, f.z + d.z * 0.05, g, [0.85, 0.8, 1.25]);
      hand(g, arms[s], puffy ? cloth('#5bb5a2', { r: 1, bump: 0.03 }) : skin, puffy);
    }
    if (bi === 3) mk(torsoGeo(BABY_TORSO, 0.4, 1.06, BABY_ZF, 0.055), cloth('#fdf6ea', { r: 1, bump: 0.035 }), 0, 0, 0, g);
    if (bi === 4) mk(torsoGeo(BABY_TORSO, 0.38, 1.06, BABY_ZF, 0.07, { puff: 0.022, period: 0.13 }), cloth('#f2b38f', { r: 0.7, bump: 0.006 }), 0, 0, 0, g);
    if (bi <= 3) for (let i = 0; i < 2; i++) mk(sph(0.024, 10, 8), M('#ffffff'), 0, 0.92 - i * 0.14, interp(BABY_TORSO, 0.92 - i * 0.14) * BABY_ZF + off + (bi === 3 ? 0.06 : 0.01), g);
    /* 머리 */
    const hr = 0.42, hc = new T.Vector3(0, 1.45, 0.03);
    mk(sph(hr, 48, 32), skin, hc.x, hc.y, hc.z, g, [1.06, 1, 1]);
    for (const s of [-1, 1]) {
      mk(sph(0.16, 24, 16), skin, s * 0.2, hc.y - 0.17, hc.z + 0.24, g, [1, 0.88, 0.75]);
      mk(sph(0.09, 14, 10), skin, s * 0.44, hc.y - 0.02, hc.z, g, [0.45, 1, 0.75]);
    }
    const hair = mk(sph(0.435, 40, 20, 0, 2 * PI, 0, 0.98), hairM, hc.x, hc.y, hc.z, g, [1.06, 1, 1]); hair.rotation.z = 0.14;
    mk(new T.ConeGeometry(0.06, 0.13, 8), hairM, 0.03, hc.y + 0.45, hc.z + 0.03, g).rotation.z = -0.4;
    eyes(g, hc, hr, 0.062, 0.34, -0.06);
    onHead(g, hc, hr * 0.99, [0, -0.26, 0.97], sph(0.042, 16, 12), M('#f0bca0', { r: 0.6 }), [1.1, 0.85, 0.7]);
    onHead(g, hc, hr * 0.98, [0, -0.5, 0.86], sph(0.045, 16, 12), M('#c9625e', { r: 0.4 }), [1.2, 0.7, 0.4]);
    cheeks(g, hc, hr, 0.56);
    const K = hr / 0.72;
    if (b.hat === 'sun') {
      mk(sph(0.8 * K, 32, 16, 0, 2 * PI, 0, 1.25), cloth('#fff0c2', { r: 0.9 }), hc.x, hc.y, hc.z, g, [1.06, 1, 1]);
      mk(new T.CylinderGeometry(1.05 * K, 1.05 * K, 0.025, 40), cloth('#fff0c2', { r: 0.9 }), hc.x, hc.y + 0.15, hc.z + 0.03, g).rotation.x = 0.12;
    } else if (b.hat === 'cap') {
      mk(sph(0.78 * K, 32, 16, 0, 2 * PI, 0, 1.2), cloth('#fbf7ef', { r: 1, bump: 0.02 }), hc.x, hc.y, hc.z, g, [1.06, 1, 1]);
    } else if (b.hat === 'knit') {
      mk(sph(0.8 * K, 32, 16, 0, 2 * PI, 0, 1.2), cloth('#ffb38a', { r: 1, bump: 0.04 }), hc.x, hc.y, hc.z, g, [1.06, 1, 1]);
      mk(new T.TorusGeometry(0.435, 0.045, 10, 36), cloth('#f28b6b', { r: 1, bump: 0.04 }), hc.x, hc.y + 0.17, hc.z, g, [1.06, 1, 1]).rotation.x = PI / 2;
      mk(sph(0.1, 16, 12), cloth('#fdfbf6', { r: 1, bump: 0.05 }), hc.x, hc.y + 0.86 * K, hc.z, g);
    }
    A.hat = new T.Vector3(-0.36, hc.y + 0.25, 0.1);
    A.top = new T.Vector3(-0.1, 1.04, 0.24);
    A.outer = new T.Vector3(-0.38, 0.6, 0.3);
    A.bottom = at(legs[-1], 0.5).add(new T.Vector3(-0.12, 0, 0));
    A.feet = at(legs[-1], 1).add(new T.Vector3(-0.08, 0, 0.08));
  }

  /* ---------- 장면 ---------- */
  let S = null;
  function init(el) {
    el.innerHTML = '';
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.outputEncoding = T.sRGBEncoding; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    const cv = renderer.domElement; cv.className = 'cv';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'lines');
    const lab = document.createElement('div'); lab.className = 'labels';
    const hint = document.createElement('div'); hint.className = 'hint'; hint.textContent = '끌어서 돌려 보기';
    el.append(cv, svg, lab, hint);
    const scene = new T.Scene();
    const cam = new T.PerspectiveCamera(30, 0.8, 0.1, 100);
    scene.add(new T.HemisphereLight(lin('#fff4e6'), lin('#f0b48c'), 0.8));
    const key = new T.DirectionalLight(lin('#fff1dd'), 1.3); key.position.set(4, 8, 6); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -4, right: 4, top: 7, bottom: -1, near: 1, far: 25 }); key.shadow.bias = -0.0008; key.shadow.radius = 4;
    scene.add(key);
    const fill = new T.DirectionalLight(lin('#d8e6ff'), 0.4); fill.position.set(-6, 3, 4); scene.add(fill);
    const rim = new T.DirectionalLight(lin('#ffffff'), 0.55); rim.position.set(-2, 5, -6); scene.add(rim);
    mk(new T.CylinderGeometry(2.7, 2.8, 0.14, 64), M('#ffd9bd', { r: 0.95 }), -0.15, -0.07, 0.2, scene).castShadow = false;
    const root = new T.Group(); scene.add(root);
    const kid = new T.Group(); kid.position.set(0.55, 0, 0); root.add(kid);
    const baby = new T.Group(); baby.position.set(-1.0, 0, 0.55); baby.rotation.y = 0.3; root.add(baby);
    /* 비·눈 */
    const N = 140, dummy = new T.Object3D();
    const rain = new T.InstancedMesh(new T.CylinderGeometry(0.012, 0.012, 0.36, 4), M('#7fa6d9', { op: 0.55 }), N);
    const snow = new T.InstancedMesh(sph(0.045, 8, 6), M('#ffffff', { r: 1, em: '#888888' }), N);
    const drops = [...Array(N)].map(() => ({ x: Math.random() * 7 - 3.6, y: Math.random() * 7, z: Math.random() * 3 - 1.2, s: 0.8 + Math.random() * 0.4 }));
    scene.add(rain, snow);
    S = { el, renderer, scene, cam, root, kid, baby, svg, lab, rain, snow, drops, dummy, yaw: 0, A: { kid: {}, baby: {} }, labels: [], kind: 'sun', wind: 0, t0: performance.now() };
    /* 끌어서 돌려 보기 */
    let drag = null;
    cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, yaw: S.yaw }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => { if (drag) S.yaw = Math.max(-0.9, Math.min(0.9, drag.yaw + (e.clientX - drag.x) / 160)); });
    cv.addEventListener('pointerup', () => { drag = null; });
    cv.addEventListener('dblclick', () => { S.yaw = 0; });
    new ResizeObserver(resize).observe(el);
    resize();
    requestAnimationFrame(loop);
  }
  function resize() {
    const w = S.el.clientWidth, h = S.el.clientHeight;
    if (!w || !h) return;
    S.renderer.setSize(w, h, false);
    S.cam.aspect = w / h;
    const z = (w < 420 ? 13.9 : 12.9) * Math.max(1, 0.95 * h / w);
    S.cam.position.set(-0.2, 3.4, z); S.cam.lookAt(-0.2, 2.95, 0);
    S.cam.updateProjectionMatrix();
    S.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    measure();
  }
  function clear(g) {
    g.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    while (g.children.length) g.remove(g.children[0]);
  }
  function measure() {
    for (const l of S.labels) { l.w = l.node.offsetWidth; l.h = l.node.offsetHeight; }
  }
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function loop(now) {
    const t = (now - S.t0) / 1000, dt = Math.min(0.05, (now - (S.last || now)) / 1000); S.last = now;
    S.root.rotation.y = S.yaw + (reduce ? 0 : Math.sin(t * 0.6) * 0.05);
    const wet = S.kind === 'rain', sn = S.kind === 'snow';
    S.rain.visible = wet; S.snow.visible = sn;
    if (wet || sn) {
      const mesh = wet ? S.rain : S.snow;
      S.drops.forEach((d, i) => {
        if (!reduce) { d.y -= dt * (wet ? 8 : 1.2) * d.s; d.x += dt * (wet ? S.wind * 0.12 : Math.sin(t + i) * 0.2); }
        if (d.y < 0) { d.y = 7; d.x = Math.random() * 7 - 3.6; }
        if (d.x > 3.6) d.x = -3.6;
        S.dummy.position.set(d.x, d.y, d.z); S.dummy.rotation.z = wet ? -S.wind * 0.03 : 0; S.dummy.updateMatrix();
        mesh.setMatrixAt(i, S.dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    S.renderer.render(S.scene, S.cam);
    place();
    requestAnimationFrame(loop);
  }
  /* 엑셀 데이터 레이블처럼: 기준점 → 꺾인 설명선 → 이름표 */
  function place() {
    const w = S.el.clientWidth, h = S.el.clientHeight, v = new T.Vector3();
    S.root.updateMatrixWorld(true);
    const sides = { L: [], R: [] };
    for (const l of S.labels) {
      v.copy(l.p); (l.who === 'kid' ? S.kid : S.baby).localToWorld(v); v.project(S.cam);
      l.ax = (v.x + 1) / 2 * w; l.ay = (1 - v.y) / 2 * h;
      sides[l.side].push(l);
    }
    let path = '';
    for (const k of ['L', 'R']) {
      const arr = sides[k].sort((a, b) => a.ay - b.ay);
      let y = 8;
      for (const l of arr) { l.y = Math.max(l.ay - l.h / 2, y); y = l.y + l.h + 6; }
      let yb = h - 8;
      for (let i = arr.length - 1; i >= 0; i--) { const l = arr[i]; l.y = Math.max(8, Math.min(l.y, yb - l.h)); yb = l.y - 6; }
      for (const l of arr) {
        const x = k === 'R' ? w - 8 - l.w : 8;
        l.node.style.transform = `translate(${x}px,${l.y}px)`;
        const ey = l.y + l.h / 2, ex = k === 'R' ? x - 2 : x + l.w + 2, bx = k === 'R' ? ex - 12 : ex + 12;
        path += `M${l.ax.toFixed(1)} ${l.ay.toFixed(1)}L${bx.toFixed(1)} ${ey.toFixed(1)}L${ex.toFixed(1)} ${ey.toFixed(1)}`;
      }
    }
    const dots = S.labels.map(l => `<circle cx="${l.ax.toFixed(1)}" cy="${l.ay.toFixed(1)}" r="3.2"/>`).join('');
    S.svg.innerHTML = `<path d="${path}"/>${dots}`;
  }

  window.Soncare3D = {
    update(el, d) {
      if (!S || S.el !== el) init(el);
      el.dataset.sky = d.kind;
      S.kind = d.kind; S.wind = d.wind || 0;
      clear(S.kid); clear(S.baby);
      S.A = { kid: {}, baby: {} };
      buildKid(S.kid, d.kid, S.A.kid);
      buildBaby(S.baby, d.baby, S.A.baby);
      S.lab.innerHTML = '';
      S.labels = [];
      const add = (who, side, list) => list.forEach(l => {
        const p = S.A[who][l.k]; if (!p) return;
        const node = document.createElement('div'); node.className = 'lb ' + who;
        const b = document.createElement('b'); b.textContent = l.t; node.append(b);
        if (l.m) { const s = document.createElement('span'); s.textContent = l.m; node.append(s); }
        S.lab.append(node);
        S.labels.push({ who, side, p, node });
      });
      add('kid', 'R', d.kidLabels);
      add('baby', 'L', d.babyLabels);
      measure();
    }
  };
})();
