// 에어코리아 대기오염정보: 실시간 측정값(오늘) + 대기질 예보(내일) → data/air.json
import { get, kst, ymdDash, save } from './lib.mjs';

const BASE = 'https://apis.data.go.kr/B552584/ArpltnInforInqireSvc';
// 시도 안에서 그 도시 측정소만 골라 써요(광주는 시 전체가 하나의 시도)
const CITY = {
  gwangyang: { sido: '전남', fc: '전남', stations: ['중동', '광양읍', '태인동', '진상면', '옥곡면', '진월면', '광영동', '금호동'] },
  gwangju:   { sido: '광주', fc: '광주', stations: null },
  gimhae:    { sido: '경남', fc: '경남', stations: ['동상동', '삼방동', '장유동', '내동', '진영읍', '대동면', '상동면', '주촌면', '부원동', '명동'] },
};
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const median = a => { const b = a.filter(x => x != null).sort((x, y) => x - y); return b.length ? b[(b.length - 1) >> 1] : null; };
const WORD = { '좋음': 1, '보통': 2, '나쁨': 3, '매우나쁨': 4, '매우 나쁨': 4 };

const out = { updated: new Date().toISOString(), cities: {} };
const bySido = {};
for (const sido of new Set(Object.values(CITY).map(c => c.sido))) {
  bySido[sido] = (await get(`${BASE}/getCtprvnRltmMesureDnsty`, { returnType: 'json', numOfRows: '300', pageNo: '1', sidoName: sido, ver: '1.3' })).items;
  const s0 = bySido[sido][0]; if (s0) console.log(`원본 예시(${sido}):`, JSON.stringify({ stationName: s0.stationName, dataTime: s0.dataTime, pm10Value: s0.pm10Value, pm10Value24: s0.pm10Value24, pm25Value: s0.pm25Value, pm25Value24: s0.pm25Value24, pm10Grade1h: s0.pm10Grade1h, pm25Grade1h: s0.pm25Grade1h, khaiGrade: s0.khaiGrade }));
}
for (const [key, c] of Object.entries(CITY)) {
  const all = bySido[c.sido];
  let pick = c.stations ? all.filter(i => c.stations.includes(i.stationName)) : all;
  const approx = !pick.length;
  if (approx) { console.warn(`${key}: 측정소를 못 찾아 ${c.sido} 전체 값을 써요. 측정소 목록: ${all.map(i => i.stationName).join(', ')}`); pick = all; }
  out.cities[key] = {
    now: {
      pm10: median(pick.map(i => num(i.pm10Value))),
      pm25: median(pick.map(i => num(i.pm25Value))),
      stations: pick.map(i => i.stationName), approx,
      time: pick.map(i => i.dataTime).filter(Boolean).sort().pop() || null,
    },
    fcst: {},
  };
  console.log(`${key} 실시간: PM10 ${out.cities[key].now.pm10} / PM2.5 ${out.cities[key].now.pm25} (${out.cities[key].now.stations.join(', ')})`);
}

// 예보: 어제·오늘 발표분을 모아 예보 대상일마다 가장 최근 발표를 써요
const hourOf = s => { const m = String(s).match(/(\d{4}-\d{2}-\d{2})\s*(\d{1,2})시/); return m ? m[1] + String(m[2]).padStart(2, '0') : ''; };
for (const code of ['PM10', 'PM25']) {
  const items = [];
  for (const off of [-1, 0]) {
    try { items.push(...(await get(`${BASE}/getMinuDustFrcstDspth`, { returnType: 'json', numOfRows: '100', pageNo: '1', searchDate: ymdDash(kst(Date.now() + off * 864e5)), InformCode: code })).items); }
    catch (e) { console.warn(`예보 ${code} ${off}: ${e.message}`); }
  }
  const latest = {};
  for (const it of items) {
    if (it.informCode && it.informCode !== code) continue;
    const d = it.informData, h = hourOf(it.dataTime);
    if (!d || !it.informGrade) continue;
    if (!latest[d] || h > latest[d].h) latest[d] = { h, grade: it.informGrade, time: it.dataTime };
  }
  for (const [d, v] of Object.entries(latest)) {
    const map = Object.fromEntries(v.grade.split(',').map(s => s.split(':').map(x => x.trim())).filter(x => x.length === 2));
    for (const [key, c] of Object.entries(CITY)) {
      const g = WORD[map[c.fc]];
      if (!g) continue;
      (out.cities[key].fcst[d] ??= {})[code === 'PM10' ? 'pm10' : 'pm25'] = g;
      out.cities[key].fcst[d].time = v.time;
    }
  }
}
for (const [key, c] of Object.entries(out.cities)) console.log(`${key} 예보:`, JSON.stringify(c.fcst));
const got = Object.values(out.cities).some(c => c.now.pm10 != null || c.now.pm25 != null || Object.keys(c.fcst).length);
if (!got) { console.error('미세먼지 값을 하나도 받지 못해 기존 파일을 그대로 둬요.'); process.exit(1); }
save('air.json', out);
