// 국립중앙의료원: 소아청소년과 병·의원 + 약국 운영시간 → data/care.json (하루 한 번)
import { get, save } from './lib.mjs';

const HOSP = 'https://apis.data.go.kr/B552657/HsptlAsembySearchService/getHsptlMdcncListInfoInqire';
const PHAR = 'https://apis.data.go.kr/B552657/ErmctInsttInfoInqireService/getParmacyListInfoInqire';
const CITY = {
  gwangyang: { Q0: '전라남도', Q1: '광양시' },
  gwangju:   { Q0: '광주광역시' },
  gimhae:    { Q0: '경상남도', Q1: '김해시' },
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
const out = { updated: new Date().toISOString(), cities: {} };
for (const [key, q] of Object.entries(CITY)) {
  const c = out.cities[key] = { clinics: [], pharmacies: [] };
  try { c.clinics = (await all(HOSP, { ...q, QD: 'D002', ORD: 'NAME' })).map(shape); }
  catch (e) { console.warn(`${key} 소아청소년과: ${e.message}`); c.error_clinic = e.message.replace(/serviceKey=[^&]*/g, ''); }
  try { c.pharmacies = (await all(PHAR, { ...q, ORD: 'NAME' })).map(shape); }
  catch (e) { console.warn(`${key} 약국: ${e.message}`); c.error_pharmacy = e.message.replace(/serviceKey=[^&]*/g, ''); }
  console.log(`${key}: 소아청소년과 ${c.clinics.length}곳, 약국 ${c.pharmacies.length}곳`);
}
if (!Object.values(out.cities).some(c => c.clinics.length || c.pharmacies.length)) { console.error('병원·약국 정보를 하나도 받지 못해 기존 파일을 그대로 둬요.'); process.exit(1); }
save('care.json', out);
