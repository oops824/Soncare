// 국립중앙의료원: 소아청소년과 병·의원 + 약국 운영시간 → data/care.json (하루 한 번)
import { get, save } from './lib.mjs';

const HOSP = 'https://apis.data.go.kr/B552657/HsptlAsembySearchService/getHsptlMdcncListInfoInqire';
const PHAR = 'https://apis.data.go.kr/B552657/ErmctInsttInfoInqireService/getParmacyListInfoInqire';
// 시도 이름이 바뀐 경우(전남광주통합시)를 대비해 여러 이름을 차례로 시도하고, 주소로 한 번 더 걸러요.
const CITY = {
  gwangyang: { addr: '광양', sub: /^광양시$/, tries: [{ Q0: '전라남도', Q1: '광양시' }, { Q0: '전남광주통합시', Q1: '광양시' }, { Q0: '전남광주통합시' }] },
  gwangju:   { addr: '광주', sub: /^(동구|서구|남구|북구|광산구)$/, tries: [{ Q0: '광주광역시' }, { Q0: '전남광주통합시', Q1: '광주시' }, { Q0: '전남광주통합시' }] },
  gimhae:    { addr: '김해', sub: /^김해시$/, tries: [{ Q0: '경상남도', Q1: '김해시' }] },
};
async function all(url, params) {
  const out = [];
  for (let page = 1; page <= 10; page++) {
    const { items, total } = await get(url, { ...params, pageNo: String(page), numOfRows: '500' });
    out.push(...items);
    if (!items.length || out.length >= total) break;
  }
  return out;
}
const hhmm = v => (v == null || v === '' ? null : String(v).padStart(4, '0'));
// 운영시간: 1=월 … 7=일, 8=공휴일
const shape = i => {
  const h = {};
  for (let d = 1; d <= 8; d++) { const s = hhmm(i[`dutyTime${d}s`]), c = hhmm(i[`dutyTime${d}c`]); if (s && c) h[d] = [s, c]; }
  return { id: i.hpid, name: i.dutyName, addr: i.dutyAddr, tel: i.dutyTel1, lat: +i.wgs84Lat || null, lon: +i.wgs84Lon || null, kind: i.dutyDivNam || '', h };
};
const inCity = (c, a) => !a || c.sub.test(String(a).split(/\s+/)[1] || '');
async function pick(url, c, extra, label) {
  for (const q of c.tries) {
    const list = (await all(url, { ...q, ...extra, ORD: 'NAME' })).filter(i => inCity(c, i.dutyAddr));
    if (list.length) { console.log(`  ${label}: ${JSON.stringify(q)} → ${list.length}곳`); return list; }
    console.log(`  ${label}: ${JSON.stringify(q)} → 0곳`);
  }
  // 그래도 없으면 기관 이름으로 찾아 주소에 적힌 시도·시군구 이름을 알아낸 뒤 다시 조회해요
  if (!c.found) {
    const probe = (await get(url, { QN: c.addr, pageNo: '1', numOfRows: '50' })).items.map(i => i.dutyAddr || '').filter(a => a.includes(c.addr) && !/경기도 광주/.test(a));
    console.log(`  ${label}: 이름 검색 주소 예시 ${JSON.stringify(probe.slice(0, 3))}`);
    if (probe.length) {
      const [q0, q1] = probe[0].split(/\s+/);
      c.found = q1 && c.sub.test(q1) && q1.includes(c.addr) ? { Q0: q0, Q1: q1 } : { Q0: q0 };
    } else c.found = 'none';
  }
  if (c.found && c.found !== 'none' && !c.tries.some(t => JSON.stringify(t) === JSON.stringify(c.found))) {
    c.tries.push(c.found);
    const list = (await all(url, { ...c.found, ...extra, ORD: 'NAME' })).filter(i => inCity(c, i.dutyAddr));
    console.log(`  ${label}: ${JSON.stringify(c.found)} → ${list.length}곳`);
    return list;
  }
  return [];
}
const out = { updated: new Date().toISOString(), cities: {} };
for (const [key, c] of Object.entries(CITY)) {
  const o = out.cities[key] = { clinics: [], pharmacies: [] };
  try {
    // QD=D002(소아청소년과)는 소아 진료를 하는 내과·가정의학과 의원도 함께 나와요. 요양병원·조산원은 빼고, 소아청소년과 전문을 앞에 둬요.
    let raw = await pick(HOSP, c, { QD: 'D002' }, `${key} 소아 진료`);
    // 진료과목 필터로 안 나오는 지역은 전체 병·의원에서 이름으로 소아청소년과를 골라요(종합병원도 포함)
    if (!raw.length) {
      const allH = await pick(HOSP, c, {}, `${key} 전체 병·의원`);
      raw = allH.filter(i => /소아|아동|어린이|키즈/.test(i.dutyName || '') || /종합병원/.test(i.dutyDivNam || ''));
      console.log(`  ${key}: 이름으로 고른 소아 진료 ${raw.length}곳`);
    }
    o.clinics = raw.map(shape)
      .filter(x => !/요양|조산/.test(x.kind + x.name))
      .map(x => ({ ...x, ped: /소아|아동|어린이|키즈/.test(x.name) }));
  } catch (e) { console.warn(`${key} 소아 진료: ${e.message}`); o.error_clinic = e.message; }
  try { o.pharmacies = (await pick(PHAR, c, {}, `${key} 약국`)).map(shape); }
  catch (e) { console.warn(`${key} 약국: ${e.message}`); o.error_pharmacy = e.message; }
  console.log(`${key}: 소아 진료 ${o.clinics.length}곳(소아청소년과 전문 ${o.clinics.filter(x => x.ped).length}곳), 약국 ${o.pharmacies.length}곳`);
}
if (!Object.values(out.cities).some(c => c.clinics.length || c.pharmacies.length)) { console.error('병원·약국 정보를 하나도 받지 못해 기존 파일을 그대로 둬요.'); process.exit(1); }
save('care.json', out);
