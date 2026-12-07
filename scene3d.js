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

  /* ---------- 7세 아이 ---------- */
  function buildKid(g, p, A) {
    const skin = M('#f7cfb3', { r: 0.62 }), hairM = M('#1a120d', { r: 0.42, side: T.DoubleSide });
    const topM = M(p.top, { r: p.topStyle === 'knit' ? 1 : 0.85 }), botM = M(p.bottom, { r: 0.9 });
    const isPad = ['pad', 'light', 'long'].includes(p.outer);
    const outM = p.outer === 'rain' ? M('#ffc52e', { r: 0.28, cc: 0.7 }) : M(p.outerC || '#f28b6b', { r: p.outer === 'light' ? 0.32 : p.outer === 'wind' ? 0.38 : 0.5 });
    const long = p.outer === 'long' || p.outer === 'rain';
    /* 다리·바지 */
    for (const s of [-1, 1]) {
      const x = s * 0.24;
      mk(capsule(0.165, 1.0), skin, x, 0.95, 0, g);
      if (p.pants === 'long') mk(capsule(0.215, 1.12), botM, x, 1.0, 0, g);
      else mk(capsule(0.215, 0.32), botM, x, 1.42, 0, g);
      /* 신발 */
      if (p.shoes === 'boots') {
        const bm = p.umb ? M('#ffb703', { r: 0.25, cc: 0.8 }) : M('#7a4e34', { r: 0.7 });
        mk(new T.CylinderGeometry(0.21, 0.23, 0.72, 24), bm, x, 0.38, 0, g);
        mk(sph(0.24, 24, 16), bm, x, 0.12, 0.1, g, [0.95, 0.55, 1.3]);
        if (!p.umb) mk(new T.TorusGeometry(0.21, 0.06, 10, 24), M('#f3e6d4', { r: 1 }), x, 0.74, 0, g).rotation.x = PI / 2;
      } else if (p.shoes === 'sandal') {
        mk(sph(0.2, 20, 12), skin, x, 0.12, 0.08, g, [0.8, 0.5, 1.3]);
        mk(sph(0.25, 24, 12), M('#c98a5e', { r: 0.8 }), x, 0.03, 0.08, g, [0.9, 0.16, 1.4]);
        mk(new T.TorusGeometry(0.17, 0.035, 8, 20, PI), M('#d9744f'), x, 0.08, 0.14, g).rotation.y = 0;
      } else {
        mk(sph(0.25, 28, 16), M('#fbfaf7', { r: 0.6 }), x, 0.14, 0.09, g, [0.88, 0.56, 1.36]);
        mk(sph(0.26, 28, 12), M('#f2643f', { r: 0.7 }), x, 0.05, 0.09, g, [0.92, 0.2, 1.4]);
      }
    }
    mk(sph(0.5, 32, 16), botM, 0, 1.56, 0, g, [1, 0.55, 0.8]);
    /* 상의 */
    mk(capsule(0.5, 0.78), topM, 0, 2.2, 0, g, [1, 1, 0.78]);
    if (p.topStyle === 'sweat' || p.topStyle === 'hoodie') mk(new T.TorusGeometry(0.47, 0.06, 10, 32), topM, 0, 1.64, 0, g, [1, 0.78, 1]).rotation.x = PI / 2;
    if (p.topStyle === 'hoodie' && (!p.outer || p.outer === 'none')) {
      mk(sph(0.52, 24, 12, 0, 2 * PI, 0, PI / 2), topM, 0, 2.62, -0.34, g, [1.05, 0.7, 0.85]).rotation.x = -0.5;
      mk(sph(0.3, 20, 10), topM, 0, 1.98, 0.38, g, [1.1, 0.55, 0.3]);
    }
    if (p.topStyle === 'knit') for (let i = 0; i < 4; i++) mk(sph(0.035, 10, 8), M('#f4e2c8', { r: 0.4 }), 0, 2.6 - i * 0.25, 0.4, g);
    /* 팔 */
    const hands = {};
    for (const s of [-1, 1]) {
      const arm = new T.Group();
      arm.position.set(s * 0.62, 2.66, 0);
      arm.rotation.z = s * 0.17;
      if (s === 1 && p.umb) { arm.rotation.z = 0.12; arm.rotation.x = -0.45; }
      g.add(arm);
      mk(capsule(0.148, 0.82), skin, 0, -0.55, 0, arm);
      const sl = p.sleeve === 'long' ? [0.172, 0.78, -0.5] : [0.18, 0.16, -0.14];
      mk(capsule(sl[0], sl[1]), topM, 0, sl[2], 0, arm);
      if (p.outer && p.outer !== 'none') {
        if (isPad) for (let i = 0; i < 4; i++) mk(sph(p.outer === 'light' ? 0.185 : 0.205, 20, 12), outM, 0, -0.12 - i * 0.24, 0, arm, [1, 0.72, 1]);
        else mk(capsule(0.198, 0.8), outM, 0, -0.5, 0, arm);
      }
      const hand = mk(sph(p.mitt ? 0.17 : 0.135, 20, 14), p.mitt ? M('#5bb5a2', { r: 1 }) : skin, 0, -1.05, 0, arm);
      hands[s] = hand;
    }
    /* 겉옷 */
    if (p.outer === 'wind' || p.outer === 'jacket') {
      mk(capsule(0.56, 0.84), outM, 0, 2.17, 0, g, [1, 1, 0.8]);
      mk(new T.TorusGeometry(0.3, 0.075, 10, 24), outM, 0, 2.88, 0, g).rotation.x = PI / 2;
      mk(new T.BoxGeometry(0.03, 1.2, 0.02), M('#3a3a3a', { r: 0.4 }), 0, 2.2, 0.45, g);
      if (p.outer === 'jacket') {
        mk(sph(0.55, 24, 12, 0, 2 * PI, 0, PI / 2), outM, 0, 2.66, -0.36, g, [1.05, 0.7, 0.85]).rotation.x = -0.5;
        for (const s of [-1, 1]) mk(new T.BoxGeometry(0.26, 0.2, 0.03), M('#000000', { op: 0.12 }), s * 0.26, 1.85, 0.44, g);
      }
    }
    if (isPad) {
      const n = p.outer === 'long' ? 9 : p.outer === 'light' ? 6 : 5;
      const y0 = p.outer === 'long' ? 0.72 : 1.55;
      quilt(g, 0, y0, 2.62, n, p.outer === 'light' ? 0.57 : 0.61, 0.82, outM, p.outer === 'long' ? 0.12 : 0);
      mk(sph(p.outer === 'light' ? 0.56 : 0.6, 32, 16), outM, 0, 2.66, 0, g, [1, 0.42, 0.82]);
      mk(new T.CylinderGeometry(0.3, 0.33, 0.24, 24), outM, 0, 2.9, 0, g);
      mk(new T.BoxGeometry(0.03, 2.66 - y0, 0.02), M('#2f2f2f', { r: 0.4 }), 0, (2.66 + y0) / 2, 0.5, g);
    }
    if (p.outer === 'rain') {
      const prof = [[0.68, 0.92], [0.64, 1.4], [0.6, 2.0], [0.58, 2.45], [0.5, 2.75], [0.32, 2.92], [0.001, 2.95]].map(a => new T.Vector2(a[0], a[1]));
      const coat = mk(new T.LatheGeometry(prof, 40), outM, 0, 0, 0, g, [1, 1, 0.84]);
      coat.material.side = T.DoubleSide;
      for (let i = 0; i < 4; i++) mk(sph(0.045, 12, 8), M('#ffffff', { r: 0.3 }), 0.12, 2.6 - i * 0.4, 0.55 - i * 0.012, g);
    }
    /* 목·머리 */
    mk(new T.CylinderGeometry(0.15, 0.16, 0.32, 16), skin, 0, 2.98, 0, g);
    const hc = new T.Vector3(0, 3.62, 0), hr = 0.85;
    mk(sph(hr, 48, 32), skin, hc.x, hc.y, hc.z, g, [1, 0.98, 0.95]);
    for (const s of [-1, 1]) mk(sph(0.2, 16, 12), skin, s * 0.82, hc.y - 0.06, 0, g, [0.45, 1, 0.75]);
    /* 머리카락: 앞머리가 눈썹까지 내려온 바가지 머리 */
    mk(sph(0.935, 48, 32, PI / 2 + 1.0, 2 * PI - 2.0, 0, 1.66), hairM, hc.x, hc.y, hc.z, g);
    mk(sph(0.95, 48, 24, PI / 2 - 1.05, 2.1, 0, 1.3), hairM, hc.x, hc.y, hc.z, g);
    const lip = mk(new T.TorusGeometry(0.95 * Math.sin(1.3), 0.05, 10, 40, 2.1), hairM, hc.x, hc.y + 0.95 * Math.cos(1.3) - 0.01, hc.z, g);
    lip.rotation.set(PI / 2, 0, PI / 2 - 1.05); lip.castShadow = false;
    eyes(g, hc, hr, 0.11, 0.33, -0.08);
    onHead(g, hc, hr * 0.99, [0, -0.24, 0.97], sph(0.065, 16, 12), M('#efb592', { r: 0.6 }), [1, 0.85, 0.7]);
    onHead(g, hc, hr * 0.985, [0, -0.46, 0.89], sph(0.085, 20, 12), M('#e07f78', { r: 0.4 }), [1.35, 0.55, 0.4]);
    cheeks(g, hc, hr, 0.52);
    /* 모자·목도리 */
    if (p.outer === 'rain') {
      const hood = mk(sph(1.0, 40, 24, PI / 2 + 0.85, 2 * PI - 1.7, 0, 1.95), outM, hc.x, hc.y + 0.02, hc.z - 0.02, g);
      hood.material.side = T.DoubleSide;
    }
    if (p.hat === 'beanie') {
      mk(sph(0.985, 40, 20, 0, 2 * PI, 0, 1.12), M('#7cc4a4', { r: 1 }), hc.x, hc.y, hc.z, g);
      mk(new T.TorusGeometry(0.89, 0.1, 12, 40), M('#5bb5a2', { r: 1 }), hc.x, hc.y + 0.42, hc.z, g).rotation.x = PI / 2;
      mk(sph(0.21, 20, 14), M('#fdfbf6', { r: 1 }), hc.x, hc.y + 1.06, hc.z, g);
    } else if (p.hat === 'sun') {
      mk(new T.CylinderGeometry(1.4, 1.4, 0.04, 48), M('#fff0c2', { r: 0.9 }), hc.x, hc.y + 0.44, hc.z, g);
      mk(sph(0.97, 40, 20, 0, 2 * PI, 0, 1.15), M('#fff0c2', { r: 0.9 }), hc.x, hc.y, hc.z, g);
      mk(new T.TorusGeometry(0.89, 0.05, 8, 40), M('#ff9f7a'), hc.x, hc.y + 0.46, hc.z, g).rotation.x = PI / 2;
    } else if (p.hat === 'cap') {
      mk(sph(0.97, 40, 20, 0, 2 * PI, 0, 1.15), M('#ff7a59', { r: 0.8 }), hc.x, hc.y, hc.z, g);
      mk(sph(0.6, 24, 12), M('#e9604a', { r: 0.8 }), hc.x, hc.y + 0.42, hc.z + 0.78, g, [1, 0.07, 0.75]);
    }
    if (p.scarf) {
      mk(new T.TorusGeometry(0.34, 0.12, 12, 28), M('#ffcf4d', { r: 1 }), 0, 2.92, 0.02, g).rotation.x = PI / 2;
      mk(new T.BoxGeometry(0.22, 0.6, 0.08), M('#ffcf4d', { r: 1 }), 0.22, 2.55, 0.42, g).rotation.z = 0.12;
    }
    /* 우산 */
    let umbTop = null;
    if (p.umb) {
      g.updateMatrixWorld(true);
      const hp = g.worldToLocal(hands[1].getWorldPosition(new T.Vector3()));
      const top = new T.Vector3(hp.x + 0.2, hp.y + 3.05, hp.z - 0.15);
      const mid = hp.clone().add(top).multiplyScalar(0.5), len = hp.distanceTo(top);
      const shaft = mk(new T.CylinderGeometry(0.025, 0.025, len, 8), M('#6b4330', { r: 0.5 }), mid.x, mid.y, mid.z, g);
      shaft.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), top.clone().sub(hp).normalize());
      const can = mk(sph(1.15, 10, 6, 0, 2 * PI, 0, 0.95), M('#ff7a59', { r: 0.55, side: T.DoubleSide, flat: true }), top.x, top.y - 1.45 * Math.cos(0) + 1.45 - 1.25, top.z, g);
      can.position.set(top.x, top.y - 0.95, top.z);
      can.rotation.z = -0.14;
      umbTop = new T.Vector3(top.x + 0.8, top.y - 0.42, top.z);
    }
    /* 이름표 기준점 */
    A.hat = new T.Vector3(0.6, 4.35, 0.35);
    A.scarf = new T.Vector3(0.3, 2.86, 0.42);
    A.top = p.outer && p.outer !== 'none' ? new T.Vector3(0.14, 2.9, 0.34) : new T.Vector3(0.36, 2.3, 0.44);
    A.outer = new T.Vector3(0.48, 2.25, 0.46);
    A.rain = A.outer;
    A.inner = new T.Vector3(0.82, 2.05, 0.1);
    A.mitt = g.worldToLocal(hands[1].getWorldPosition(new T.Vector3())).add(new T.Vector3(0.1, 0, 0.1));
    A.bottom = long ? new T.Vector3(0.3, 0.72, 0.2) : new T.Vector3(0.3, 1.15, 0.22);
    A.shoes = new T.Vector3(0.32, 0.18, 0.4);
    A.umb = umbTop || A.hat;
  }

  /* ---------- 돌 아기 ---------- */
  const SUIT = ['#fff3c4', '#ffe0d0', '#ffd6e2', '#d9ecff', '#ffe7a8', '#c9ead9', '#ff9e86', '#f08a6e'];
  function buildBaby(g, b, A) {
    const bi = b.bi, skin = M('#f6d4bc', { r: 0.6 }), hairM = M('#2a1d15', { r: 0.5, side: T.DoubleSide });
    const suit = M(SUIT[bi], { r: bi === 5 ? 1 : bi >= 6 ? 0.5 : 0.85 });
    const legM = bi === 0 ? skin : bi === 1 ? M('#f7c9b6', { r: 0.85 }) : suit;
    const puffy = bi >= 6;
    /* 몸통(앉은 자세) */
    if (puffy) quilt(g, 0, 0.32, 1.0, 4, 0.66, 0.9, suit, 0.06);
    else mk(sph(0.62, 32, 20), suit, 0, 0.62, 0, g, [1, 1.05, 0.9]);
    if (bi === 3) for (let i = 0; i < 3; i++) mk(sph(0.035, 10, 8), M('#ffffff'), 0, 0.95 - i * 0.2, 0.55, g);
    if (bi === 4) { quilt(g, 0, 0.45, 1.0, 3, 0.66, 0.92, M('#f2b38f', { r: 0.7 })); }
    if (bi <= 2) for (let i = 0; i < 2; i++) mk(sph(0.035, 10, 8), M('#ffffff'), 0, 0.85 - i * 0.18, 0.56, g);
    /* 다리·발 */
    for (const s of [-1, 1]) {
      const leg = mk(capsule(puffy ? 0.2 : 0.17, 0.42), legM, s * 0.26, 0.22, 0.42, g); leg.rotation.x = PI / 2;
      if (bi === 1) { const sk = mk(capsule(0.16, 0.12), skin, s * 0.26, 0.22, 0.66, g); sk.rotation.x = PI / 2; }
      mk(sph(0.17, 20, 14), bi === 0 ? skin : bi >= 5 ? suit : M('#ffffff', { r: 0.9 }), s * 0.26, 0.22, 0.82, g, [0.9, 0.85, 1.15]);
    }
    /* 팔 */
    for (const s of [-1, 1]) {
      const arm = mk(capsule(puffy ? 0.16 : 0.13, 0.38), bi >= 2 ? suit : skin, s * 0.6, 0.78, 0.12, g); arm.rotation.z = s * 0.55;
      if (bi < 2) { const sl = mk(capsule(0.145, 0.08), suit, s * 0.52, 0.92, 0.1, g); sl.rotation.z = s * 0.55; }
      mk(sph(puffy ? 0.15 : 0.12, 16, 12), puffy ? M('#5bb5a2', { r: 1 }) : skin, s * 0.8, 0.56, 0.2, g);
    }
    /* 머리 */
    mk(new T.CylinderGeometry(0.16, 0.18, 0.2, 16), skin, 0, 1.18, 0, g);
    const hc = new T.Vector3(0, 1.75, 0), hr = 0.72;
    mk(sph(hr, 48, 32), skin, hc.x, hc.y, hc.z, g, [1.08, 1, 1]);
    for (const s of [-1, 1]) {
      mk(sph(0.26, 24, 16), skin, s * 0.36, hc.y - 0.3, 0.42, g, [1, 0.9, 0.8]);
      mk(sph(0.15, 14, 10), skin, s * 0.76, hc.y - 0.04, 0, g, [0.45, 1, 0.75]);
    }
    const hair = mk(sph(0.745, 40, 20, 0, 2 * PI, 0, 0.98), hairM, hc.x, hc.y, hc.z, g, [1.08, 1, 1]); hair.rotation.z = 0.14;
    mk(new T.ConeGeometry(0.1, 0.22, 8), hairM, 0.05, hc.y + 0.78, 0.05, g).rotation.z = -0.4;
    eyes(g, hc, hr, 0.105, 0.34, -0.06);
    onHead(g, hc, hr * 0.99, [0, -0.25, 0.97], sph(0.07, 16, 12), M('#f0bca0', { r: 0.6 }), [1.1, 0.85, 0.7]);
    onHead(g, hc, hr * 0.98, [0, -0.5, 0.86], sph(0.075, 16, 12), M('#c9625e', { r: 0.4 }), [1.2, 0.7, 0.4]);
    cheeks(g, hc, hr, 0.56);
    if (b.hat === 'sun') {
      mk(sph(0.8, 32, 16, 0, 2 * PI, 0, 1.05), M('#fff0c2', { r: 0.9 }), hc.x, hc.y, hc.z, g, [1.08, 1, 1]);
      mk(new T.CylinderGeometry(1.05, 1.05, 0.03, 40), M('#fff0c2', { r: 0.9 }), hc.x, hc.y + 0.38, hc.z + 0.05, g).rotation.x = 0.15;
    } else if (b.hat === 'cap') {
      mk(sph(0.78, 32, 16, 0, 2 * PI, 0, 0.98), M('#fbf7ef', { r: 1 }), hc.x, hc.y, hc.z, g, [1.08, 1, 1]);
    } else if (b.hat === 'knit') {
      mk(sph(0.8, 32, 16, 0, 2 * PI, 0, 0.98), M('#ffb38a', { r: 1 }), hc.x, hc.y, hc.z, g, [1.08, 1, 1]);
      mk(new T.TorusGeometry(0.66, 0.08, 10, 36), M('#f28b6b', { r: 1 }), hc.x, hc.y + 0.44, hc.z, g, [1.08, 1, 1]).rotation.x = PI / 2;
      mk(sph(0.16, 16, 12), M('#fdfbf6', { r: 1 }), hc.x, hc.y + 0.86, hc.z, g);
    }
    A.hat = new T.Vector3(-0.62, 2.3, 0.2);
    A.top = new T.Vector3(-0.25, 1.15, 0.4);
    A.outer = new T.Vector3(-0.55, 0.72, 0.42);
    A.bottom = new T.Vector3(-0.3, 0.24, 0.55);
    A.feet = new T.Vector3(-0.3, 0.2, 0.92);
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
    key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -4, right: 4, top: 6, bottom: -1, near: 1, far: 25 }); key.shadow.bias = -0.0008; key.shadow.radius = 4;
    scene.add(key);
    const fill = new T.DirectionalLight(lin('#d8e6ff'), 0.4); fill.position.set(-6, 3, 4); scene.add(fill);
    const rim = new T.DirectionalLight(lin('#ffffff'), 0.55); rim.position.set(-2, 5, -6); scene.add(rim);
    mk(new T.CylinderGeometry(2.7, 2.8, 0.14, 64), M('#ffd9bd', { r: 0.95 }), -0.15, -0.07, 0.2, scene).castShadow = false;
    const root = new T.Group(); scene.add(root);
    const kid = new T.Group(); kid.position.set(0.6, 0, 0); root.add(kid);
    const baby = new T.Group(); baby.position.set(-0.95, 0, 0.55); baby.scale.setScalar(0.85); baby.rotation.y = 0.3; root.add(baby);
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
    const z = (w < 420 ? 12.9 : 11.9) * Math.max(1, 0.95 * h / w);
    S.cam.position.set(-0.15, 3.0, z); S.cam.lookAt(-0.15, 2.55, 0);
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
