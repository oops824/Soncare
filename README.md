# Soncare

날씨에 맞춘 7세 아이와 돌 아기의 옷차림, 미세먼지·기상특보, 야간·휴일 진료 소아과와 약국 정보를 한 곳에서 보여주는 웹사이트예요.

- 지역: 광양(기본), 광주, 김해
- 기준 시간: 오전 9시 ~ 오후 6시 (오전 / 낮 / 오후 세 구간)
- 날씨(맑음·흐림·비·눈)와 바람을 반영한 체감온도로 옷의 종류·길이·재질을 추천해요
- 추천 옷을 입은 7세 아이와 돌 아기가 3D(three.js)로 그려지고, 옷마다 이름표(설명선)가 붙어요. 끌어서 돌려 볼 수 있어요
- 저녁 8시(한국 시간)부터는 다음 날 옷차림이 먼저 나와요. 페이지를 열어 둔 상태여도 8시가 되면 자동으로 넘어가요 (`index.html`의 `PREP_HOUR`로 바꿀 수 있어요)

## 날씨 데이터: 기상청 단기예보

[공공데이터포털](https://www.data.go.kr)의 **기상청_단기예보 조회서비스**(VilageFcstInfoService_2.0)를 써요.

1. 공공데이터포털에서 "기상청_단기예보 조회서비스" 활용 신청 → 일반 인증키(**Decoding**)를 복사해요.
2. 이 저장소 **Settings → Secrets and variables → Actions → New repository secret**
   - Name: `KMA_SERVICE_KEY`, Value: 복사한 키
3. **Actions → 기상청 예보 갱신 → Run workflow**로 한 번 실행하면 `data/weather.json`이 만들어지고, 이후 매시간 자동 갱신돼요.

인증키가 브라우저에 노출되지 않도록 GitHub Actions가 서버 쪽에서 예보를 받아 `data/weather.json`에 저장하고, 사이트는 그 파일만 읽어요.

| 지역 | 기준 위치 | 기상청 격자 (nx, ny) |
|---|---|---|
| 광양 | 광양시청 | 73, 70 |
| 광주 | 광주광역시청 | 58, 74 |
| 김해 | 김해시청 | 94, 77 |

체감온도는 기상청 기준: 기온 10℃ 이하·풍속 1.3m/s 이상이면 겨울철 바람냉각 체감온도식, 5~9월은 습도를 반영한 여름철 체감온도식을 써요.

## 배포
Settings → Pages → Branch `main` / root 를 선택하면 GitHub Pages로 배포돼요.

로컬에서 예보 받기: `KMA_SERVICE_KEY=키 node scripts/fetch-kma.mjs`
