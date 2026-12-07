// 공공데이터포털 공통 호출 도구 (JSON/XML 응답 모두 처리, 인증키는 로그에 남기지 않아요)
import { writeFileSync, mkdirSync } from 'node:fs';

export const KEY = process.env.DATA_GO_KR_KEY || process.env.KMA_SERVICE_KEY;
if (!KEY) { console.error('DATA_GO_KR_KEY(또는 KMA_SERVICE_KEY) 환경변수가 필요해요.'); process.exit(1); }

const decode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();

function parseXml(xml) {
  const auth = xml.match(/<returnAuthMsg>([\s\S]*?)<\/returnAuthMsg>/);
  if (auth) throw new Error(`인증 오류: ${auth[1]}`);
  const code = xml.match(/<resultCode>([\s\S]*?)<\/resultCode>/)?.[1];
  const msg = xml.match(/<resultMsg>([\s\S]*?)<\/resultMsg>/)?.[1];
  if (code === '03') return { items: [], total: 0 };
  if (code && !['00', '0', '0000'].includes(code)) throw new Error(`${code} ${msg}`);
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m =>
    Object.fromEntries([...m[1].matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)].map(x => [x[1], decode(x[2])])));
  return { items, total: +(xml.match(/<totalCount>(\d+)<\/totalCount>/)?.[1] ?? items.length) };
}
function parseJson(j) {
  if (!j?.response) throw new Error(`예상과 다른 응답: ${JSON.stringify(j).slice(0, 160)}`);
  const h = j.response.header;
  if (h && h.resultCode === '03') return { items: [], total: 0 };
  if (h && !['00', '0'].includes(h.resultCode)) throw new Error(`${h.resultCode} ${h.resultMsg}`);
  let it = j?.response?.body?.items;
  if (it && !Array.isArray(it)) it = it.item ?? [];
  if (it && !Array.isArray(it)) it = [it];
  return { items: it || [], total: +(j?.response?.body?.totalCount ?? (it || []).length) };
}

export async function get(base, params, label = base.split('/').slice(-2).join('/')) {
  const u = new URL(base);
  u.search = new URLSearchParams({ serviceKey: KEY, ...params });
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
      const text = await r.text();
      const t = text.trim();
      if (t.startsWith('{')) return parseJson(JSON.parse(t));
      if (t.startsWith('<')) return parseXml(t);
      throw new Error(`알 수 없는 응답(HTTP ${r.status}): ${t.slice(0, 120)}`);
    } catch (e) {
      last = e;
      if (/인증 오류/.test(e.message)) break;
      await new Promise(res => setTimeout(res, 2000 * (i + 1)));
    }
  }
  const shown = Object.entries(params).map(([k, v]) => `${k}=${v}`).join('&');
  throw new Error(`${label}?${shown} 실패: ${last.message}`);
}

export const kst = (ms = Date.now()) => new Date(ms + 9 * 3600e3);
export const ymdDash = d => d.toISOString().slice(0, 10);

export function save(name, obj) {
  mkdirSync('data', { recursive: true });
  writeFileSync(`data/${name}`, JSON.stringify(obj));
  console.log(`data/${name} 저장 완료`);
}
