// 기상청 기상특보 현황: 발효 중인 특보 + 예비특보 → data/warn.json
import { get, save } from './lib.mjs';

const BASE = 'https://apis.data.go.kr/1360000/WthrWrnInfoService';
// 특보 구역 표기 예: "전남광주통합시(광양, 여수)", "광주광역시", "경상남도(김해, 양산)", "경기도(광주, 여주)"
// 시도 이름이 맞고, 괄호 안 세부 구역이 없거나(시도 전체) 그 도시가 들어 있을 때만 해당돼요.
const CITY = {
  gwangyang: { prov: ['전라남도', '전남', '전남광주통합시', '전남광주'], token: '광양' },
  gwangju:   { prov: ['광주광역시', '광주', '전남광주통합시', '전남광주'], token: '광주', whole: ['광주광역시', '광주'] },
  gimhae:    { prov: ['경상남도', '경남'], token: '김해' },
};
function groups(regions) {
  const out = []; let depth = 0, cur = '';
  for (const ch of regions) {
    if (ch === '(') depth++; if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.map(g => { const m = g.match(/^([^(]+)(?:\(([^)]*)\))?/); return { prov: (m?.[1] || g).trim(), subs: m?.[2] ? m[2].split(/[,.·]\s*/).map(x => x.trim()) : null }; });
}
function hits(key, regions) {
  const c = CITY[key];
  return groups(regions).some(g => {
    if (c.whole && c.whole.includes(g.prov)) return true;
    if (!c.prov.includes(g.prov)) return false;
    return !g.subs || g.subs.some(x => x === c.token || x.startsWith(c.token));
  });
}
const { items } = await get(`${BASE}/getPwnStatus`, { numOfRows: '10', pageNo: '1', dataType: 'JSON' });
const it = items[0] || {};
const lines = s => String(s || '').split(/\r?\n/).map(x => x.trim()).filter(x => x && x !== '없음');
const out = { updated: new Date().toISOString(), tmFc: it.tmFc || null, raw: { t6: it.t6 || '', t7: it.t7 || '' }, cities: {} };
for (const key of Object.keys(CITY)) out.cities[key] = { active: [], pre: [] };
// 발효 중: "o 강풍주의보 : 구역들"
for (const l of lines(it.t6)) {
  const m = l.replace(/^o\s*/, '').match(/^([^:]+?)\s*:\s*(.+)$/);
  if (!m) continue;
  for (const key of Object.keys(CITY)) if (hits(key, m[2]) && !out.cities[key].active.some(x => x.name === m[1].trim())) out.cities[key].active.push({ name: m[1].trim() });
}
// 예비특보: "(1) 풍랑 예비특보" 다음 줄들에 "o 12월 08일 새벽(00시~06시) : 구역들"
let cur = '';
for (const l of lines(it.t7)) {
  const head = l.match(/^\(\d+\)\s*(.+)$/);
  if (head) { cur = head[1].trim(); continue; }
  const m = l.replace(/^o\s*/, '').match(/^(.+?)\s*:\s*(.+)$/);
  if (!m || !cur) continue;
  for (const key of Object.keys(CITY)) if (hits(key, m[2])) out.cities[key].pre.push({ name: cur, when: m[1].trim() });
}
console.log('발표', out.tmFc, JSON.stringify(out.cities));
if (!it.t6 && !it.t7) console.log('응답 항목:', Object.keys(it).join(', ') || '(없음)');
save('warn.json', out);
