// 기상청 단기예보(공공데이터포털 VilageFcstInfoService_2.0)를 받아 data/weather.json으로 저장해요.
// 실행: KMA_SERVICE_KEY=발급받은키(Decoding) node scripts/fetch-kma.mjs
import { writeFileSync, mkdirSync } from 'node:fs';

const KEY = process.env.KMA_SERVICE_KEY;
if (!KEY) { console.error('KMA_SERVICE_KEY 환경변수가 필요해요.'); process.exit(1); }

const CITIES = {
  gwangyang: { name: '광양', lat: 34.9407, lon: 127.6959 },
  gwangju:   { name: '광주', lat: 35.1601, lon: 126.8514 },
  gimhae:    { name: '김해', lat: 35.2285, lon: 128.8894 },
};

// 기상청 격자 변환(위경도 → nx, ny, Lambert Conformal Conic)
export function toGrid(lat, lon) {
  const RE = 6371.00877, GRID = 5.0, SLAT1 = 30.0, SLAT2 = 60.0, OLON = 126.0, OLAT = 38.0, XO = 43, YO = 136;
  const D = Math.PI / 180, re = RE / GRID, s1 = SLAT1 * D, s2 = SLAT2 * D, olon = OLON * D, olat = OLAT * D;
  let sn = Math.log(Math.cos(s1) / Math.cos(s2)) / Math.log(Math.tan(Math.PI / 4 + s2 / 2) / Math.tan(Math.PI / 4 + s1 / 2));
  let sf = Math.pow(Math.tan(Math.PI / 4 + s1 / 2), sn) * Math.cos(s1) / sn;
  let ro = re * sf / Math.pow(Math.tan(Math.PI / 4 + olat / 2), sn);
  let ra = re * sf / Math.pow(Math.tan(Math.PI / 4 + lat * D / 2), sn);
  let th = lon * D - olon;
  if (th > Math.PI) th -= 2 * Math.PI;
  if (th < -Math.PI) th += 2 * Math.PI;
  th *= sn;
  return { nx: Math.floor(ra * Math.sin(th) + XO + 0.5), ny: Math.floor(ro - ra * Math.cos(th) + YO + 0.5) };
}

// 한국 시간 기준 날짜/시각
const kst = (ms = Date.now()) => new Date(ms + 9 * 3600e3);
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');

// 발표시각(02,05,08,11,14,17,20,23시)은 약 10분 뒤부터 조회 가능
function latestBase() {
  const now = kst(Date.now() - 15 * 60e3);
  const h = now.getUTCHours();
  const hours = [23, 20, 17, 14, 11, 8, 5, 2];
  const b = hours.find(x => x <= h);
  if (b === undefined) return { date: ymd(kst(Date.now() - 15 * 60e3 - 864e5)), time: '2300' };
  return { date: ymd(now), time: String(b).padStart(2, '0') + '00' };
}

async function fetchFcst(nx, ny, base) {
  const u = new URL('https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst');
  u.search = new URLSearchParams({ serviceKey: KEY, pageNo: '1', numOfRows: '1500', dataType: 'JSON', base_date: base.date, base_time: base.time, nx, ny });
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(u);
      const j = await r.json();
      const code = j?.response?.header?.resultCode;
      if (code !== '00') throw new Error(`${code} ${j?.response?.header?.resultMsg}`);
      return j.response.body.items.item;
    } catch (e) {
      if (i === 2) throw e;
      await new Promise(r => setTimeout(r, 2000 * (i + 1)));
    }
  }
}

// 강수량·적설 글자값 → 숫자: '강수없음'/'적설없음'→0, '1mm 미만'→0.5, '30.0~50.0mm'→30, '50.0mm 이상'→50
function amount(v) {
  if (v == null || /없음/.test(v)) return 0;
  if (/미만/.test(v)) return 0.5;
  const n = parseFloat(String(v).replace(/[^0-9.~]/g, '').split('~')[0]);
  return Number.isFinite(n) ? n : 0;
}

// 항목들을 {날짜: {시: {...}}}로 묶기
function group(items, into) {
  for (const it of items) {
    const h = +it.fcstTime.slice(0, 2);
    const day = (into[it.fcstDate] ??= {});
    const row = (day[h] ??= { h });
    const v = it.fcstValue;
    switch (it.category) {
      case 'TMP': row.t = +v; break;          // 1시간 기온(℃)
      case 'WSD': row.v = +v; break;          // 풍속(m/s)
      case 'SKY': row.sky = +v; break;        // 하늘상태
      case 'PTY': row.pty = +v; break;        // 강수형태
      case 'POP': row.pop = +v; break;        // 강수확률(%)
      case 'REH': row.reh = +v; break;        // 습도(%)
      case 'PCP': { const n = amount(v); if (n) row.pcp = n; break; } // 1시간 강수량(mm)
      case 'SNO': { const n = amount(v); if (n) row.sno = n; break; } // 1시간 신적설(cm)
    }
  }
}

const latest = latestBase();
const today = ymd(kst());
// 오늘 02시 발표분: 오늘 9~18시가 이미 지난 뒤에도 오늘 예보를 채우기 위해 함께 받아요
const early = { date: today, time: '0200' };
const out = { base: latest.date + latest.time.slice(0, 2), updated: new Date().toISOString(), cities: {} };

for (const [key, c] of Object.entries(CITIES)) {
  const { nx, ny } = toGrid(c.lat, c.lon);
  const merged = {};
  if (latest.date === today && latest.time !== '0200' || latest.date !== today) {
    try { group(await fetchFcst(nx, ny, early), merged); } catch (e) { console.warn(`${c.name} 02시 발표분 실패:`, e.message); }
  }
  group(await fetchFcst(nx, ny, latest), merged); // 최신 발표분이 덮어씀
  const days = {};
  for (const [d, hrs] of Object.entries(merged)) {
    days[d] = Object.values(hrs).filter(r => r.t != null).sort((a, b) => a.h - b.h);
  }
  out.cities[key] = { name: c.name, nx, ny, days };
  console.log(`${c.name} (nx=${nx}, ny=${ny}) ${Object.keys(days).join(', ')}`);
}

mkdirSync('data', { recursive: true });
writeFileSync('data/weather.json', JSON.stringify(out));
console.log('data/weather.json 저장 완료, 발표', out.base);
