# 청감 타워 (Cochlea Tower) — CLAUDE.md

> 2026 서울시립 북서울미술관 전시 사운드 프로젝트 "모든 귀는 [ ] 이다"의 전시장 TV 화면과 관객용 모바일 웹.
> 관람객이 아이패드에서 달팽이를 보내면 실시간으로 미술관 TV에 나타난다.
> 결정권은 원우리 작가에게 있다.

---

## 0. 이 레포와 SVart의 관계 — 2026-11-09 사용자 확정

- **검사 앱과 백엔드 계약의 원본은 `SVart` 레포**입니다. 사용자 지시에 따라 이전 SVartSoft 기준은 더 이상 적용하지 않습니다.
- 현재 payload는 `v:2`, `codeVersion:2`, 청감 코드는 `IWS-RLF(13.2k/6)`입니다. 수신 컬렉션은 같은 Firebase 프로젝트 `svart-tower`의 `ears`입니다.
- `cloud/schema.js`, `config.js`, `firebase.js`, `feed.js`는 SVart/cloud에서 동기화합니다. 수정은 SVart에서 먼저 하고 `python3 scripts/sync-tower-cloud.py`로 복사합니다. `--check`는 차이를 읽기만 합니다.
- `profile.maxFreqHz`는 **8,000~20,000Hz 실제값**입니다. 타워에서 8~16kHz를 늘리는 예전 변환은 제거했습니다. 기존 v1 데이터도 Hz 그대로 그립니다.
- 기존 v1 문서는 계속 읽고, 새로운 전송·쓰기 규칙은 v2를 사용합니다. 개인정보 설정(이름 저장/표시 기본 false)은 유지합니다.
- Firestore 규칙과 인덱스도 SVart가 원본입니다. 현재 로컬 수정이며 실제 프로젝트 배포와 main 푸시는 별도 요청 전까지 하지 않습니다.
- `ref/`는 커밋하지 않습니다.

## 1. 실행 방법

```bash
# 로컬 서버
python3 -m http.server 8766   # SVart(8765)와 겹치지 않게

# 가짜 데이터 모드 (Firebase 없이 개발)
http://localhost:8766/wall/?mock=1
http://localhost:8766/wall/?mock=1&arrive=15   # 15초마다 가짜 도착

# 관객용 모바일 가짜 데이터 모드 (코드 자동 입력 예시)
http://localhost:8766/?mock=1&code=IWS-RLF%2813.2k%2F6%29

# 로컬 에뮬레이터 (SVart 폴더에서 먼저 에뮬레이터 실행 필요)
http://localhost:8766/wall/?emulator=1
```

에뮬레이터 실행 (SVart 폴더에서):
```bash
PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH firebase emulators:start --only firestore --project svart-test
```

## 2. 키보드 단축키와 디버그 창
- `D` : 디버그 창 열기/닫기. 창 안에서 데이터 모드(실제 DB / 테스트 가짜 데이터 / 에뮬레이터, 누르면 주소를 바꿔 다시 엶), 자동 회전, 인식 박스, 주파수 글자를 버튼으로 바꾸고 키 설명을 볼 수 있다. **달팽이** 목록에서 고르면 움직이는 더듬이와 점액까지 확대해 볼 수 있다. '시험 달팽이 보내기'는 이 화면에만 나오고 DB에 쓰지 않는다.
- `F` 전체화면, `R` 달팽이 비우기, `B` 인식 박스·이름표, `O` 자동 회전, `P` 다변기 부품 떨어뜨리기(스케치의 D를 옮김), 드래그로 타워 돌리기
- 디버그 창이 열려 있을 때 스페이스 = 시험 달팽이 한 마리

## 3. 피드 API (SVart/cloud/feed.js에서 넘겨받음)

```js
window.svartFeed.startFeed({
  onInitial(list),          // 첫 서버 스냅샷 목록
  onArrive(ear, { animate }), // 새 도착 (animate:false면 연출 없이 풀에만)
  onRemove(earId),          // 숨김/제거
  onCount(total)            // 전체 마리 수
});
```

ear 객체 필드:
```
earId, code, codeVersion, profile, name, lang, seat,
createdAt(ms), hidden, app
```

profile 필드: `volDb, lowDb, highDb, register, maxFreqHz, sensitivity, twistAmount, centerDeg, centerImage, dominantEar, earStrength, pitchMode, pitchIndex`  
Part 2 항목은 null일 수 있다.

## 4. 프로필 → 달팽이 변환 (`mapping.js`)

`mapping.js`가 검사 프로필을 렌더링 값으로 변환하고, `snail-sticker.js`의 `SnailArt`가 그린다. TV와 모바일이 두 파일을 공유한다.

| 실제 데이터 | 비주얼 |
|---|---|
| `volDb` | 몸 크기 |
| `register` LOW/MID/HIGH | 둥근 껍질 위치 |
| `lowDb`, `highDb` | 꼬리가 말리는 정도, 머리 모양 |
| `twistAmount` | 몸과 껍질의 이중나선 꼬임. v1에 이 값이 없으면 `maxFreqHz`로 추정 |
| `centerDeg` | 선과 잔광 색 |
| `dominantEar` LEFT/RIGHT | 뻗었다 움츠러드는 더듬이 |
| `pitchMode` F/B/H | 네모/혼합/원형 점액 |

TV의 도착 높이 기준점은 `maxFreqHz`(없으면 14kHz)로 계산한다. `tower.js`의 `CFG.ARRIVAL_SPREAD`(0.12)와 달팽이 ID를 이용해 그 기준점 주변의 포탈 및 거주 위치를 정한다. 같은 ID는 같은 주파수에서 같은 위치를 얻는다.

## 5. 미확정 목록 (원우리 작가 확인 필요)

config.js의 미확정 항목과 같음:
- `STORE_NAMES` / `SHOW_NAMES`: 이름 저장·표시 (기본 false)
- `BANNED_WORDS`: 금칙어 목록 (기본 비어 있음)
- `MOBILE_URL`: 관객용 주소는 정했고, SVart의 QR 표시 화면에 연결이 필요하다. 아래 모바일 항목 참조.
- `EAR_CODE_LETTER_NAMES`: earCode 글자 이름
- `CFG.MAX_SNAILS`: 현재 TV 화면 최대 마리 수(40, 임시)
- 달팽이 ↔ 타워 비주얼 최종 대응

## 6. 작업 규칙 (SVart 8장과 같음)

- 결정권은 원우리 작가에게 있다. 미확정은 설정값으로 빼 둔다.
- 캐릭터 별칭('말…이')을 화면, 코드, 주석 어디에도 쓰지 않는다.
- 흰 바탕의 귀여운 3D·게임풍으로 돌아가지 않는다.
- 강한 스트로브는 쓰지 않는다.
- `cloud/`는 복사본이므로 이 레포에서 고치지 않는다.
- `ref/`는 커밋하지 않는다.
- main 푸시는 사용자가 확인한 뒤에 한다.

## 7. 진행 기록

### 2026-11-06 — 타워 레포 세우기 & 화면 구현 (Claude)
- SVartTower 레포 세우기: `.gitignore`, `cloud/` 복사본(262b339), `lib/p5.min.js`, CLAUDE.md, SETUP.md
- `index.html`: p5.js 달팽이관 타워 화면. `?mock=1` 가짜 데이터 모드, `?emulator=1` 에뮬레이터 모드
- `mapping.js`: profile → 달팽이 변환 (모두 임시 주석)
- Claude가 임의로 정한 것: ON_STAGE=32, 교체 주기 20초, 카드 순환 7초, 도착 연출 2초 올라오기+3초 커짐, 번인 방지 이동 2분마다 3px

### 2026-11-10 — 실제 비주얼(ref/tower.js) 포트 (Claude, `tower-visual` 브랜치)
- 사용자 지시: `ref/tower.js`가 실제 비주얼이다. 화면을 모두 갈아엎고 거기에 맞춘다. 백엔드(`cloud/`)와 달팽이 모양은 건드리지 않는다. 달팽이는 흰 종이에 붙은 스티커처럼 보여야 한다.
- 파일 구조: `index.html`(껍데기) → `mapping.js` → `snail-sticker.js` → `app.js` → `tower.js`.
  - `tower.js`: `ref/tower.js`의 포트. WEBGL 3D 타워, 종이 배경, 서울 실시간 날씨·시간대, 종이비행기, 필름 그레인. 바꾼 곳은 `포트:` 주석(데모는 `?demo=1`일 때만, `launchSnail`이 달팽이를 돌려줌, `towerReady / towerOverlay / towerKey` 연결, `noTint()` → `tint(255)`).
  - `snail-sticker.js`: 예전 `index.html`의 달팽이 모양 코드(몸·더듬이·껍질)를 그대로 옮기고, 한 장으로 그려 `makeSticker`로 스티커를 만든다. 스티커는 멈춘 그림이라 점액 파티클은 없다.
  - `app.js`: 피드 연결, 무대·풀 관리, 카드, 마리 수, 디버그, 새벽 새로고침.
- 사용자가 고른 것: 스티커 안쪽은 검정 바탕 + 흰 종이 테두리. 남긴 것은 전체 마리 수와 달팽이 소개 카드(QR은 뺌). 실시간 날씨는 tower.js 그대로(open-meteo, 전시장 인터넷 필요).
- 달팽이가 앉는 높이는 tower.js대로 `maxFreqHz`(없으면 14000Hz). 예전의 '저음·고음 → 앉는 잎'은 없어졌다. 볼륨 → 크기는 스티커 크기 배율로 남겼다.
- Claude가 정한 임시값: 무대 최대 60(`CFG.MAX_SNAILS`, tower.js 값), 스티커 크기 배율 0.8~1.2, 카드는 왼쪽 아래 흰 종이 카드, 도착 카드 고정 14초, 스티커 만들기 60ms 간격.
- 주의: 스티커는 draw 밖(타이머)에서 만든다. p5 1.9.4 WEBGL에서 `noTint()` 뒤 그리기가 오류로 멈춰 `tint(255)`로 바꿨다(원본 ref도 같은 오류가 남).
- 확인: `?mock=1&arrive=15`로 타워, 스티커, 종이비행기 도착, 카드, 마리 수가 나오고 약 58fps. 실제 Firebase 피드와 TV 실기기는 미확인. 커밋 전.
- 11/10 추가(사용자 요청): 그레인 0.16 → 0.07, 무늬 바꾸는 간격 2 → 4프레임. 밤 하늘·조명·스티커 밝기를 올림(`computeLook`, 원본 값은 `포트:` 주석). 디버그 창에 버튼과 키 설명, 데이터 모드 전환을 넣음. 값은 모두 Claude가 정함.

### 2026-11-12 — 네온 버전(ref/sketch (14).js)으로 비주얼 교체 (Claude, `tower-visual` 브랜치)
- 사용자 지시: 백엔드 로직은 그대로 두고 모든 비주얼을 `ref/sketch (14).js`에 맞춘다. 11/10의 3D 종이 타워(`ref/tower.js` 포트)는 이 버전으로 대체됐다.
- `tower.js`: `ref/sketch (14).js`의 포트. 검은 배경, 네온 기둥과 잎사귀 둘레길, 포탈 접속, 인식 박스와 청감 코드 이름표, 다변기 부품 이스터에그. 캔버스 2D만 쓴다(WEBGL 아님). 바꾼 곳은 `포트:` 주석(데모는 `?demo=1`일 때만, `towerReady / towerOverlay / towerKey` 연결, 부품 키 D → P).
- `snail-sticker.js`: 달팽이 모양 코드는 그대로. `makeSnailImage`가 검은 바탕 그림을 만들고 여백을 잘라 낸다. tower.js가 `screen`으로 합성해 선만 빛난다. 흰 종이 스티커는 없앴다.
- `app.js`: 피드 → `addSnail(hz, img, earId, 포탈 여부)`. 이름표는 `ear.code`. 소개 카드, 마리 수 글자, 번인 이동, 날씨·시간대 버튼은 없앴다.
- 사용자가 고른 것: 달팽이는 스케치대로 빛나는 선, 소개 카드와 마리 수는 둘 다 뺌, 다변기 부품은 그대로 넣음.
- Claude가 정한 것: 부품 키를 P로 옮김, 무대 최대 40(스케치 값), 볼륨 → 크기 0.8~1.2배 유지. 달팽이 선 색은 우리 모양 그대로(⑥ 중앙 색)이고 잎·포탈·발밑 빛은 스케치대로 높이 색이다.
- 확인: `?mock=1&arrive=15`에서 타워, 달팽이, 포탈 접속, 이름표, 부품, 디버그 창이 나오고 약 57~60fps, 오류 없음. 실제 Firebase 피드와 TV 실기기는 미확인.


### 2026-11-12 — SVart 결과 달팽이 및 도착 위치 반영 (Codex, `tower-visual` 브랜치)

- SVart 로컬 `dev`의 결과 렌더러(`3788b31`)를 기준으로 `SnailArt`를 만들었다. 피드에 오디오 파형이 없어 SVart의 무음 파형을 적용했다. 손끝 인터랙션은 제외했다.
- 움직이는 점액과 `D` 패널의 달팽이 선택·확대 보기를 추가했다. 선택한 달팽이가 타워에서 내려가면 미리보기를 닫는다.
- `d5ff14a`에서 고역 한계 기준점 주변으로 도착 위치를 분산했다. 위치 계산과 디버그 기능은 로컬 테스트로 확인했다.

### 2026-11-12 — 관객용 모바일 웹 (Codex, `a3ee4d9`)

- 같은 레포의 `/mobile/`에서 별도 관객용 화면을 제공한다. TV는 기존 루트 경로를 사용한다. 관객용 예정 주소는 [청감 타워 모바일](https://acornriver.github.io/SVartTower/mobile/)이다.
- `mobile/ear-code.js`는 `IWS-RLF` 또는 `IWS-RLF(13.2k/6)`를 읽는다. 글자만 있으면 크기와 꼬임에 기본값을 쓰고, 직접 입력한 코드는 근사 EQ로 재생한다.
- `mobile/mobile.js`는 숨김 처리되지 않은 최근 Firestore 달팽이 24개를 읽는다. QR URL의 `ear`는 Firestore 문서 ID이며, 저장된 프로필로 입력칸과 EQ를 채운다. 함께 전달한 `code`는 검사 기록을 아직 읽을 수 없을 때 사용한다.
- `mobile/audio.js`는 하나의 플레이어와 두 EQ 체인으로 재생 위치를 유지하면서 내 EQ와 선택한 달팽이의 EQ를 전환한다. 개인별 검사 음량 대신 공통 출력 기준과 근사 음량 보정을 사용한다. 세 사운드스케이프 원본은 SVart의 `media/audio/`에서 복사했다.
- 코드 입력, QR 조회, EQ 전환을 모의 테스트로 확인했다. SVart 검사 종료 화면에서 QR을 표시하는 연결, GitHub Pages 배포 확인, 실제 Firebase·아이폰 검증이 남아 있다. QR URL 생성 방법은 [SETUP.md](SETUP.md#관객용-모바일-qr-연결)를 참고한다.


### 2026-11-12 — 관객용 모바일 타워 탐색

- `mobile/tower-view.js`가 기존 `tower.js`의 입체 타워를 모바일에서 실행하고, 모바일이 이미 받아온 달팽이 목록을 연결한다.
- 좌우로 밀면 타워를 돌리고, 보이는 달팽이를 누르면 해당 달팽이의 청각 다변화 장치로 이동한다. 키보드와 스크린 리더 사용자는 타워 아래 목록에서 같은 기능을 사용할 수 있다.
- 화면에 표시되는 문구는 **청각 다변화 장치**, **내 귀로 듣기**, **이 달팽이의 귀로 듣기**로 통일했다.


### 2026-11-21 — 관객용을 첫 화면으로, TV는 /wall/ (Claude)

- 사용자 결정: 기기 자동 인식 대신 주소를 나눈다. 첫 화면(`/`)은 관객용 모바일, 전시장 TV는 `/wall/`이다(이름도 사용자가 고름). 공개 레포라 완전히 숨겨지지는 않으며 `noindex`만 넣었다.
- `index.html`(관객용)은 공유 파일을 루트에서, 자기 파일을 `mobile/`에서 읽는다. 소리는 `mobile/audio/`. TV는 `wall/index.html`이 `../`로 같은 파일을 읽는다.
- 예전 `/mobile/` 주소는 `mobile/index.html`이 쿼리를 유지한 채 첫 화면으로 넘긴다.
- 남은 일: Mac Studio 키오스크 주소를 `/wall/`로 바꾸기, SVart의 `MOBILE_URL`을 첫 화면 주소로 바꾼 뒤 `cloud/` 다시 동기화.
- 11/21 도메인 연결: `allearsare.love`(Cloudflare DNS). GitHub Pages는 `tower-visual` 브랜치에서 배포된다(`main` 아님). 관객용 `https://allearsare.love/`, TV `https://allearsare.love/wall/`. SVart `MOBILE_URL`도 이 주소로 바꿨다.

## 11/22 동물 유형·영어판 (SVart에서 작업)
- 휴대폰 화면(루트)에 청감 코드로 고른 동물 이름·한 줄 소개, '동물별로 귀 고르기' 칩, 선택한 귀 이름을 넣었습니다. 판정은 SVart가 원본인 `cloud/snailAnimal.js`(동기화 대상)입니다. 이모티콘은 쓰지 않습니다(사용자 지시).
- 영어판: `mobile/i18n.js`. SVart QR에 `lang=en`이 붙으면 영어로 열리고, 위쪽 KO/EN 버튼으로도 바꿀 수 있습니다. 화면 문구는 `data-i18n` 키로 채웁니다.
- 전시장 TV(`/wall/`) 이름표는 그대로 코드만 둡니다(사용자 선택).
- 휴대폰 듣기(11/22 2차): 곡 6개(SVart 감상 화면과 같은 순서·이름, 드롭다운). 작가 곡 3개는 곡이 오기 전까지 SVart와 같은 북서울 녹음 임시(`mobile/audio/water-road·car·walk-stair.m4a`, `mobile.js`의 `TRACK_FILES`). A/B 버튼 대신 '내 귀 ↔ 고른 달팽이 귀' 슬라이더(같은 크기로 섞임, `audio.js`의 `configure(own, other, mix)`). 고르면 그 달팽이 귀(오른쪽 끝)로 시작.
- 도착 높이·위치(11/22 2차): `CFG.FREQ_MAP`을 13~18 kHz가 둘레길 대부분을 쓰도록 리맵핑(운영 DB 기준 15~17 kHz 폭 0.157 → 0.231, 전체 표준편차 0.168 → 0.220). 새로 도착하는 달팽이(포탈)는 `frontHome()`이 기준 높이 ±0.16 안에서 지금 카메라 쪽 자리를 고르고, 이미 있는 달팽이와 겹치는 자리는 피함(가짜 데이터 19마리 중 16마리가 정면 쪽). 처음 불러오는 달팽이는 예전처럼 ID로 정한 자리. 기준값은 Claude가 정함.
- 다변기 이스터에그(11/22 전달분 반영): 바닥 부품을 실제 시행착오 STL 47개 모양으로(`variator-parts.js` 데이터는 손으로 고치지 않음, `variator-drop.js`가 tower.js의 `addPart / dropPart / updateParts / drawPart`를 같은 이름으로 다시 정의, tower.js의 예전 부품 코드는 그대로 둠). TV(`wall/index.html`)와 휴대폰(루트 `index.html`, `defer`) 둘 다(사용자 선택). 휴대폰은 `mobile/tower-view.js`에서 `CFG.PART_MESH = 0`(윤곽선만). 데이터 다시 만들기는 `tools/variator/`(README 포함). 콘솔: `VariatorDrop.list()`, `VariatorDrop.drop(번호)`, `VariatorDrop.clear()`. 확인: 47개, P 키 낙하, `drop(3)` 4조각, 내려앉은 조각 모두 바닥에 닿음, 최대 18조각에서 TV·휴대폰 60fps(이 맥 헤드리스), 콘솔 오류 없음. 실제 TV 컴퓨터·휴대폰에서는 미확인.
- 마릿수·피드(11/22 사용자 지시): `CFG.MAX_SNAILS` 40 → 70 → **60**(타워에 한 번에 올라와 있는 수, 70은 너무 빽빽하다는 사용자 지시), `CloudConfig.FEED_LIMIT` 500 → 150(TV가 처음 불러오는 최근 달팽이 수, SVart `cloud/config.js`가 원본). 가짜 데이터로 70마리까지 채워 60fps·메모리 증가 없음 확인(이 맥 헤드리스). 휴대폰 화면은 따로 최근 24마리만 읽어 그대로.

## 11/24 저사양 모드 `?lite=1` (Claude, `low-spec` 브랜치)
- 작가님 맥(macOS Mojave, 맥북 프로 13 인텔 i5 2.8GHz, 8GB)에서 `/wall/`이 약 5fps. 원인은 달팽이 그림을 100ms마다 다시 그리는 비용(타워에 붙이는 순간 그려져서 측정상 `drawImage`에 잡힘)과 레티나 2배 화면.
- `/wall/?lite=1`: 화면 배율 1, 달팽이 움직임을 16장(150ms 간격)만 한 번 그려 두고 앞뒤로 되풀이(`SNAIL_PERF.loopFrames`), 빛 번짐을 shadowBlur 대신 넓은 반투명 선, 달팽이 발밑 둥근 빛 끔, 잎의 가장 넓은 번짐 선 끔, 최대 40마리. 기본 주소(`?lite` 없음)는 예전과 같다. **→ 12/08부터 TV는 저사양 모드가 기본**(아래 12/08 절).
- 하나씩 바꿔 보기: `?dpr=1|2 &halo=0|1|2 &wideglow=0|1 &loop=0|16 &spritems=150 &blur=0|1 &max=40 &blend=screen|lighter|source-over`.
- 측정 도구 `tools/perf/bench.mjs`(헤드리스 Chrome, GPU 끄고 CPU 2.5배 느리게 = 원래 코드가 작가님 맥과 비슷한 4fps). 실제 데이터 34마리 기준 4.4fps → 30fps. 실제 작가님 맥에서는 미확인.

## 11/24 선택된 달팽이 크게 보기 (작가가 2번 표본 패널 선택 → TV 기본)
- `focus.js`(TV만, `wall/index.html`에서 로드). 기본은 2번 표본 패널. `?focus=0` 끔, `?focus=1|3`은 고르지 않은 시안. V 키 = 시안 바꾸기(끔→1→2→3), N 키 = 다른 달팽이.
- 1 돋보기: 달팽이 옆 둥근 렌즈(높이 색 테, 도는 눈금, 배율) + 이어지는 선. 2 표본 패널: 오른쪽 고정 카드(청감 코드, 동물 귀, 고역 한계 막대, 도착 시각) + 타워 위 모서리 표시와 점선. 3 확대 인셋: 타워 반대편 사각형, 확대선, 자 눈금.
- 고르기는 자동: 9초마다 앞쪽에 보이는 달팽이 하나, 새로 도착한 달팽이는 다 나타나면 바로. 동물 이름은 `cloud/snailAnimal.js`. 값(9초, 크기, 위치)은 Claude가 정함.
- 11/24 사용자 지시: TV에서 글자가 너무 작음 → `CFG.TEXT_SCALE` 1.6(화면 짧은 변 1080 기준, `uiS()`로 화면 크기에 비례). 이름표, 접속 표시, 20 Hz/20 kHz 글자, 표본 패널(크기·여백·글자) 모두 적용. 휴대폰 타워는 1. 달팽이 최대 수 `CFG.MAX_SNAILS` 60 → **42**(저사양 모드도 42).
- 11/26 휴대폰 화면도 같은 최적화(사용자 지시, 아이폰 12 Pro에서 조금 끊김): `mobile/tower-view.js`에서 움직임 16장 되풀이, shadowBlur 끔, 발밑 빛·넓은 번짐 끔, 화면 배율 최대 1.5. 주소에 `?loop= &blur= &halo= &dpr=`를 붙이면 그 값이 우선. 측정(390×844@3, CPU 3배 느리게): 6.2fps → 19.6fps. 실제 아이폰에서는 미확인.

## 12/01 관객용 모바일 탐색·감상 개편 (Codex)

- 작가 피드백과 사용자 확정에 따라 타워, 듣기, 보조 코드 입력으로 단순화했다. 카드 목록·동물 필터·곡 선택 UI를 제거하고 키보드·스크린 리더 접근을 위한 작은 귀 선택 드롭다운을 제공한다.
- 달팽이 탭 또는 드롭다운 선택이 재생을 시작한다. 기존 여섯 곡 순서대로 각 파일이 끝나면 다음 곡을 재생하며, 마지막에는 멈추고 다시 듣기를 제공한다. 감상 중 다른 귀를 선택할 때 곡과 재생 위치를 유지한다.
- 내 코드는 상단 **내 귀** 대화상자에 입력한다. QR은 기존 ear/code/hue/lang 계약을 유지한다. 코드 편집 중에는 그림만 미리 보여주고 적용 전까지 청취 프로필을 유지한다.
- 선택한 달팽이가 최근 24개 목록에서 밀려나도 감상 중인 프로필을 유지한다. 슬라이더 혼합 비율의 합을 1로 바꿔 같은 설정일 때 중간에서 약 3dB 커지던 문제를 줄였다.
- 모의 DOM·오디오 테스트로 탭 재생, 여섯 곡 진행·완료·재시작, QR 실제 프로필, 목록 갱신 중 선택 유지, 코드 편집, 재생 거부 후 재시도를 확인했다. 실제 브라우저·아이폰 레이아웃과 자동 곡 전환은 미확인이다. 현재 실행 환경의 로컬 서버 바인딩이 제한됐다.
- SVart 로컬 tour.js에는 감상 완료 후 음성 안내가 끝나고 3초 뒤 자동 전송하는 코드가 이미 있다. 현재 자동 순환의 완료 기준은 여섯 파일 전체 길이가 아닌 15초씩 여섯 구간(90초)이다. 이 동작과 중복 전송 방지를 읽기 전용 모의 테스트로 확인했다. SVart 파일은 이번에 수정하지 않았다.
- 작가 곡 세 항목은 여전히 기존 임시 녹음 파일을 사용한다. 배포 전 실제 납품 파일로 교체해야 한다.

## 12/01 모바일 브라우저 호환·UX 회귀 점검 (Codex)

- iOS Safari·Android 계열에서 사용하는 슬라이더의 양쪽 브라우저 스타일, 44px 조작 영역, 작은 화면 줄바꿈, 화면 안전영역, vh/svh 높이 대응을 정리했다. 내 귀 대화상자는 visualViewport에 맞춰 높이·위치를 조정한다.
- 재생 대기·일시정지 표시를 동기화하고, 곡 전환 중 이전 파일의 재생 위치가 남지 않게 했다. 오디오 실패 후 재시도는 파일을 다시 로드한다. iOS 오디오 컨텍스트의 interrupted 상태에서 재생을 멈추고 탭으로 이어 듣도록 안내한다.
- 늦게 도착한 QR 프로필과 선택한 달팽이 ID가 같으면 자기 자신과 비교하지 않도록 선택을 정리한다. 최근 피드 갱신은 열려 있는 네이티브 귀 선택창의 항목을 교체하지 않고 닫힌 뒤 반영한다.
- 두 손가락 확대·취소된 터치·앱 전환·대화상자 뒤쪽 탭이 달팽이 선택으로 처리되지 않도록 했다. 타워 요소 크기가 바뀌면 캔버스도 맞춰 갱신하고 이전 터치 좌표를 폐기한다.
- 회귀 테스트는 `node --experimental-vm-modules tests/mobile-ux.cjs`, `node tests/mobile-touch.cjs`로 실행한다. 자동 진행, QR, 재시도, 재생 Promise 경합, 입력 취소, 터치·회전 상태를 모의 DOM·오디오로 검증한다. 실제 브라우저 엔진이나 실기기를 에뮬레이션하는 테스트는 아니다.
- 실제 삼성 인터넷·Chrome·아이폰 Safari 화면 및 오디오 재생은 아직 미확인이다. 연결된 브라우저 제어 도구가 없고 로컬 서버 바인딩이 제한된 환경이라 화면 검증을 수행하지 못했다.

## 12/01 원우리 작가 곡 적용 (Claude)

- 휴대폰 감상의 첫 곡(원우리)을 임시 녹음(water-road)에서 작가 곡으로 바꿨다: `mobile/audio/wonwoori.m4a`. 작가·희언님 바이노럴 렌더 중 **정면(az000) 하나**만 쓴다(사용자 선택: 휴대폰은 내 귀·다른 귀를 한 파일로 비교하는 구조라 ⑥ 방향은 반영하지 않음. 방향 반영은 전시장 아이패드만). 원본은 SVart `render/wonwoori-2026-11-30/`.
- 휴대폰 음원은 크기를 맞추지 않은 원래 녹음(−34 ~ −50 LUFS)이라, 원우리 곡만 혼자 크지 않게 기존 가장 큰 곡과 같은 −34 LUFS로 만들었다(끝 1.5 s 울림 꼬리를 처음에 겹쳐 이음매 없음, AAC 192k, Claude가 정함). 쿠빈·콜라보는 아직 임시 녹음.
- 같은 날 Codex의 휴대폰 개편(위 두 절)을 브라우저로 점검: 원우리 곡 재생(3:07), 곡 끝 → 다음 곡 이어 듣기, 귀 고르기·비교 슬라이더, 영어판, 320px(가로 넘침 없음), 내 귀 대화상자, TV `/wall/` 콘솔 오류 없음, `tests/mobile-ux.cjs`·`mobile-touch.cjs` 통과. 로컬 `serve-tower.py`는 Range 요청을 지원하지 않아 곡 중간 건너뛰기는 로컬에서 처음으로 돌아감(실제 사이트는 206 지원, 앱 문제 아님). 실제 아이폰·갤럭시는 미확인. Codex 개편은 이미 `b80b746`·`1452a17`로 배포돼 있었고, 원우리 곡은 `6fe4c8f`로 `tower-visual`에 배포.

## 12/02 SVart → SVartTower QC (Codex)

- 상세 결과는 docs/qc/2026-12-02-review.md. 로컬 71개 스크립트 구문, v2 코드 64,800개 조합, QR, 공유 모듈, sender 오프라인 큐·동시 전송, 자동 전송, 모바일·터치, 결과 문구를 점검했다.
- TV의 서버 첫 목록이 오면 캐시에만 있던 무대·풀·대기열 항목을 정리한다. mock/emulator는 운영 캐시를 불러오지 않는다.
- 모바일 QR의 실제 업로드가 직접 조회보다 늦게 끝나도 목록 스냅샷을 통해 프로필을 갱신한다. 직접 적용한 입력은 유지한다.
- TV 표본 패널의 교체 대기 항목이 이미 삭제됐다면 표시하지 않는다.
- SVart feed.js의 오프라인 시작 후 재시도 부재를 재현했다. 원본 쓰기 권한이 없어 docs/qc/svart-feed-recovery.patch로 준비했으며 cloud 복사본은 수정하지 않았다. tests/feed-recovery.cjs로 임시 적용·재연결·중지 검증을 통과했다.
- 모바일 곡별 원본 RMS 차이 최대 18.2dB, SVart 자동 모드의 15초×6 감상, 펠릭스·콜라보 임시 파일은 후속 확인 항목이다.
- 공식 로컬 서버 바인딩과 에뮬레이터 접속이 EPERM으로 막혀 실제 브라우저 E2E·규칙 테스트·실기기·헤드폰 검증은 완료하지 못했다. 이번 수정은 로컬이며 원격 배포하지 않았다.

## 12/02 추가 QC 수정·커밋·푸시 (Codex)

- SVart 원본 dev에 3adbf9c로 피드 복구 및 구독 수명 테스트를 반영했다. cloud/feed.js는 검증용 SVart 복사본의 sync-tower-cloud.py로 동기화했다.
- 피드의 오프라인·SDK·리스너 오류 재시도, 중지·재시작 세대 구분, 지연 콜백 차단, 카운트 타이머 정리, 가짜 피드 타이머·마릿수를 수정했다.
- 모바일 QR 성공 후 늦은 조회 오류의 상태 덮기, 마지막 곡 종료 후 탐색 재생을 추가 수정했다. tests/mobile-ux.cjs에 재현 테스트를 넣었다.
- tests/feed-recovery.cjs는 현재 소스를 직접 검증하는 회귀 테스트다. 기존 패치 적용 실험을 대체했다. tests/system-qc.cjs는 SVART_QC_ROOT로 검증용 원본을 지정할 수 있다.
- 기존 QC 보고서와 수정 사항을 함께 tower-visual에 커밋·푸시한다. 원래 로컬 Git 이력은 권한 제한으로 원격과 별도 동기화가 필요하다.
- 실제 브라우저·실기기·에뮬레이터 검증은 환경 제한으로 미완료이며, 모바일 곡간 레벨과 두 곡 납품 대기는 후속 항목이다.

## 12/02 쿠빈·콜라보 작가 곡 적용 (Claude)

- 휴대폰 감상 2·3번째 곡을 임시 녹음(car, walk-stair)에서 작가 곡으로 바꿨다: `mobile/audio/felix.m4a`(펠릭스 쿠빈 <반짝이는 레지스터>, 3:25), `mobile/audio/collab.m4a`(원우리 × 펠릭스 쿠빈 <레지스터 응답>, 3:01). 원우리 곡처럼 −34 LUFS·AAC 192k(Claude가 정함). 만든 법은 SVart `scripts/prepare-felix.sh`, 원본은 SVart `render/felix-2026-12-01/`.
- `tests/system-qc.cjs`·`tests/mobile-ux.cjs`의 곡 목록을 새 파일 이름으로 바꿨다. 같은 날 Codex QC 수정(TV 피드 재시도 등)을 SVart `cloud/feed.js`(19ff803)에 먼저 넣고 동기화했고, system-qc의 예전 '15초 순환 자동 전송' 점검은 SVart의 새 여섯 곡 끝까지 듣기 방식에 맞게 바꿨다(Claude가 정함). system-qc 11개, mobile-ux, mobile-touch, feed-recovery 통과. 실제 휴대폰 재생은 미확인.
- 예전 임시 파일 `mobile/audio/car.m4a`·`walk-stair.m4a`·`water-road.m4a`는 이제 쓰지 않지만 지우지 않았다.

<!-- ▼ kakao-g2-bridge 규칙: SVart / SVartTower 저장소의 CLAUDE.md 끝에 붙습니다 (install.sh 가 자동 추가) ▼ -->

## 12/02 영어 동물 제목 관사 (Claude)
- SVart `cloud/snailAnimal.js`에서 동기화: 영어 제목을 모음 앞 `an`으로('You're an Owl Snail!', 차민휘 님 녹음 기준), 다람쥐 소개 'in the treetops'. mobile-ux·mobile-touch·system-qc 통과.

## 12/06 휴대폰 음악 크기 (Claude)
- 원우리 작가 제보 '휴대폰 청감타워 음악이 아주 작게 나옴': 휴대폰 6곡이 약 −34 LUFS(북서울 소리 −42~−49)인데 `mobile/audio.js` 출력이 0.23배(−12.8 dB)를 더 곱해 실제 약 −47~−62 LUFS였다.
- 6곡을 −18 LUFS·트루피크 −1.5 dBTP(리미터)·AAC 192k 48 kHz로 다시 만들었다(SVart `scripts/prepare-tower-mobile-audio.py`, 원우리는 정면 원본 WAV, 쿠빈·콜라보는 작가 마스터, 북서울 소리는 SVart 웹용 파일). 출력은 1배, 마지막에 피크 리미터(DynamicsCompressor −2 dB, 비율 20)를 둬 EQ로 올린 대역이 넘치지 않게 했다. 숫자는 Claude가 정함.
- `tests/mobile-ux.cjs` 모의 오디오에 리미터를 더했고, `tests/system-qc.cjs`는 휴대폰 곡을 형식·길이로만 대조하고 SVart 감상 보내기 검사를 12/06 선택지 흐름(작가 세 곡 뒤 선택지, 1분 무응답이면 보냄)으로 바꿨다. 실제 휴대폰 청취는 미확인.

## 12/07 휴대폰 비교 슬라이더에 귀별 크기 반영 (Claude)
- 사용자 요청으로 SVart 슬라이더 규칙과 대조. EQ(저음·고음 셸프 200 Hz/4 kHz, 음역 피크 100/400/2500 Hz +3 dB Q1, 코드 글자 ±8 dB)는 SVart `earCode.js`와 같았고, **볼륨은 반영되지 않았음**.
- 사용자 선택 '상대 차이로 반영': 내 귀는 0 dB 그대로, 다른 귀는 두 사람이 ①에서 고른 크기 차이(`volDb`, 그 사람 − 나)만큼. 더 크게는 +12 dB까지(귀 보호, 마지막 리미터 있음), 더 작게는 그대로, 한쪽 크기를 모르거나 내 귀가 없으면 0 dB (`mobile/audio.js`의 `earVolumeGains`, 숫자는 Claude가 정함).
- SVart의 '원래 소리' 칸은 휴대폰에 넣지 않음(사용자 선택: 휴대폰은 내 귀 ↔ 다른 귀 비교가 핵심).
- 검사: `tests/mobile-ux.cjs`에 크기 차이·+12 상한·모를 때 0 dB, SVart `tests/e2e/qc/tower.mjs mobile-local`에 실제 브라우저 귀별 크기. 휴대폰 4개 테스트·mobile-local 통과. 실제 휴대폰 청취는 미확인.

## 12/07 (2차) 귀별 크기 차이를 최대 ±4 dB로 (Claude)
- 사용자 결정(SVart와 같은 규칙): 크기 차이가 크면 음량 차이에만 귀가 쏠려, 귀마다 ①에서 고른 크기(−40~0 dB)를 가운데 −20 dB 기준 ±4 dB로 줄여 맵핑(−40 → −4, −20 → 0, 0 → +4). 내 귀는 0 dB 그대로, 다른 귀는 두 맵핑의 차이(최대 ±4 dB). 12/07 1차의 '그대로 차이, 위로 +12 dB까지'를 대신함 (`mobile/audio.js`의 `earVolumeOffsetDb`·`earVolumeGains`).
- 검사: `tests/mobile-ux.cjs`(−4 / +2.7 / +1 / 양 끝 +4 dB). 실제 휴대폰 청취는 미확인.
- 같은 날 사용자 제보: '내 귀로 듣기'를 누르면 타워에서 골라 둔 동물 귀가 지워져 다시 골라야 했음 → 슬라이더만 내 귀 쪽(0)으로 옮기고 고른 귀는 유지. 위 이름·달팽이 그림은 슬라이더가 기운 쪽(더 크게 들리는 귀)을 보여 줌(Claude가 정함, `mobile/mobile.js`). 검사 `tests/mobile-ux.cjs`.

## 12/07 (3차) 귀별 크기 차이 ±6 dB, EQ 1.5배 (Claude)
- 원우리 작가 '아까는 과했고 지금은 너무 안 남, 음량·EQ 차이 조금만 더' → 사용자 선택: SVart 감상과 같이 크기 맵핑 ±4 → ±6 dB(`mobile/audio.js`의 `EAR_VOLUME_SPREAD_DB`), 비교 EQ 1.5배(②③ 최대 ±15 dB, ④ +4.5 dB, `mobile/ear-code.js`의 `COMPARISON_EQ_SCALE`).
- 검사: `tests/mobile-ux.cjs`(−6 / +4 / +1.5 / 양 끝 +6 dB) 등 4개 통과. 실제 휴대폰 청취는 미확인.

## 12/08 TV 저사양 모드 기본 (Claude)
- 사용자 지시: TV `/wall/`은 주소에 아무것도 없어도 저사양 모드(`tower.js`의 `PERF`). 예전 모양은 `/wall/?lite=0`. 작가님이 `/wall/?lite=1`을 북마크해 두어 그 주소도 그대로 저사양 모드로 열림(지우지 말 것, 작가 요청).
- 휴대폰 화면(루트)은 예전처럼 `?lite=1`일 때만(같은 `tower.js`를 쓰므로 경로로 나눔, `/wall/`에서만 기본 켬. 휴대폰은 `mobile/tower-view.js`가 따로 가볍게 맞춤, 겹침 방식 `screen` 그대로). Claude가 정함.
- 확인(로컬 헤드리스): `/wall/`·`/wall/?lite=1` 저사양, `/wall/?lite=0` 예전, `/` 휴대폰 예전과 같음, 콘솔 오류 없음. 실제 TV 맥에서는 미확인.

## 12/08 `backup` 브랜치 = 가장 안전한 백업 (Claude)
- 사용자 지시: 그날 배포본 `8ae4ad8`(TV 저사양 기본)을 `backup` 브랜치로 보관. 문제가 생기면 이 판으로 되돌림(`git push origin backup:tower-visual`, 사용자 확인 뒤). 손대지 않음. SVart도 같은 이름 `backup` = `ee4e462`.

## 12/10 동물 고르기 바꿈 (SVart에서 동기화, Claude)
- 작가 요청 '하마 귀만 나온다': `cloud/snailAnimal.js`가 맞는 동물을 모두 모아 그중 하나를 청감 코드로 정해지는 랜덤으로 고름(사용자 선택). 같은 코드는 언제나 같은 동물. 이미 저장된 달팽이도 휴대폰·타워에서 동물이 바뀔 수 있음. 규칙을 바꾸면 SVart와 함께 배포할 것.
- **allearsare.love 앞의 Cloudflare가 .js를 최대 4시간 캐시함**(HTML은 캐시 안 함). 그래서 `index.html`·`wall/index.html`에서 `snailAnimal.js?v=20261210`처럼 버전을 붙임. 바로 반영돼야 하는 .js를 바꾸면 이 값을 올리거나 새로 붙일 것.
- `tests/system-qc.cjs`의 '1분 무응답이면 자동 보내기' 검사를 지금 동작(버튼으로만)으로 고침. `mobile-ux`·`feed-recovery`·`system-qc`는 `node --experimental-vm-modules`로 돌림.
