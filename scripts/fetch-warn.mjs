// 기상청 기상특보 현황: 발효 중인 특보 + 예비특보 → data/warn.json
import { get, save } from './lib.mjs';

const BASE = 'https://apis.data.go.kr/1360000/WthrWrnInfoService';
// 특보 구역 표기 예: "전라남도(광양, 여수, ...)", "광주광역시", "경상남도(김해, 양산, ...)"
const MATCH = {
  gwangyang: r => /전라남도\([^)]*광양/.test(r) || /전라남도(?!\()/.test(r),
  gwangju:   r => /광주(광역시)?(?![^(]*\))/.test(r.replace(/경기도\([^)]*\)/g, '')),
  gimhae:    r => /경상남도\([^)]*김해/.test(r) || /경상남도(?!\()/.test(r),
};
const { items } = await get(`${BASE}/getPwnStatus`, { numOfRows: '10', pageNo: '1', dataType: 'JSON' });
const it = items[0] || {};
const lines = s => String(s || '').split(/\r?\n|(?=\so\s)/).map(x => x.trim().replace(/^o\s*/, '').replace(/^\(\d+\)\s*/, '')).filter(x => x && x !== '없음');
const out = { updated: new Date().toISOString(), tmFc: it.tmFc || null, raw: { t6: it.t6 || '', t7: it.t7 || '' }, cities: {} };
for (const key of Object.keys(MATCH)) out.cities[key] = { active: [], pre: [] };
for (const l of lines(it.t6)) {
  const [name, ...rest] = l.split(' : ');
  const regions = rest.join(' : ');
  for (const [key, m] of Object.entries(MATCH)) if (regions && m(regions)) out.cities[key].active.push({ name: name.trim() });
}
for (const l of lines(it.t7)) {
  const parts = l.split(' : ');
  const name = parts[0].trim(), regions = parts.slice(1).join(' : '), when = parts.length > 2 ? parts[1].trim() : '';
  for (const [key, m] of Object.entries(MATCH)) if (regions && m(regions)) out.cities[key].pre.push({ name, when });
}
console.log('발표', out.tmFc, JSON.stringify(out.cities));
if (!it.t6 && !it.t7) console.log('응답 항목:', Object.keys(it).join(', ') || '(없음)');
save('warn.json', out);
