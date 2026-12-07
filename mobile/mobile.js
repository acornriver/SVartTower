'use strict';

const get = id => document.getElementById(id);
const input = get('ear-code');
const player = get('player');
const play = get('play');
const seek = get('seek');
const dialog = get('own-dialog');
const comparison = new EarComparison(player);
const queryParams = new URLSearchParams(location.search);
const isMock = queryParams.get('mock') === '1';
// SVart 감상 화면과 같은 여섯 곡 순서. 원우리 곡은 12/01 작가 곡(바이노럴 정면 az000, 사용자 선택: 휴대폰은 방향 반영 없이 정면 하나).
// 쿠빈·콜라보 곡은 12/02 작가 곡(SVart scripts/prepare-felix.sh, 원우리 곡과 같은 −34 LUFS).
const TRACKS = [
  { key: 'wonwoori', file: 'wonwoori' }, { key: 'felix', file: 'felix' },
  { key: 'collab', file: 'collab' }, { key: 'water', file: 'water' },
  { key: 'train-go', file: 'train-go' }, { key: 'car-move', file: 'car-move' },
];
let visibleEars = [];
let own = null;
let ownArt = null;
let appliedOwnArt = null;
let selected = null;
let selectedArt = null;
let mix = 0;
let inputRevision = 0;
let trackIndex = 0;
let sequenceFinished = false;
let playbackRequest = 0;
let buffering = false;
let trackReady = false;
let pickerSignature = '';
let lastPaint = 0;

function status(id, key) {
  const element = get(id);
  element.dataset.key = key || '';
  element.textContent = key ? tr(key) : '';
  element.hidden = !key;
}

function animalOf(ear) {
  return ear && window.SnailAnimal ? window.SnailAnimal.fromCode(ear.code) : null;
}
function earLabel(ear) {
  const animal = animalOf(ear);
  return animal ? window.SnailAnimal.earName(animal, mobileLang) : tr('otherEar');
}

function drawArt(canvas, art, now) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  const scale = Math.min(canvas.width / 440, canvas.height / 248);
  ctx.scale(scale, scale);
  ctx.translate(58, 2);
  art.updateSlime(now);
  art.drawSlime(ctx, now);
  art.tailX = art.draw(ctx, now);
  ctx.restore();
}
function paintPreview(now) {
  if (!document.hidden && now - lastPaint >= 1000 / 24) {
    if (dialog.open && ownArt) drawArt(get('own-preview'), ownArt, now);
    if (!get('listen').hidden) {
      // 슬라이더가 내 귀 쪽이면 내 달팽이, 다른 귀 쪽이면 그 달팽이 (12/07 (2차): '내 귀로 듣기' 뒤에도 고른 귀를 남겨 두므로)
      const art = selectedArt && appliedOwnArt && mix < 0.5 ? appliedOwnArt : (selectedArt || appliedOwnArt);
      if (art) drawArt(get('selected-preview'), art, now);
    }
    lastPaint = now;
  }
  requestAnimationFrame(paintPreview);
}

function previewOwn(result) {
  ownArt = result ? new SnailArt(mapProfile(result.profile, result.v ?? result.codeVersion), 0, performance.now()) : null;
  get('own-specimen').hidden = !ownArt;
  get('own-code').textContent = result?.code ?? '';
  const animal = animalOf(result);
  get('own-animal').textContent = result ? earLabel(result) : '';
  get('own-animal-line').textContent = animal ? window.SnailAnimal.line(animal, mobileLang) : '';
}
function setOwn(result, messageKey) {
  own = result;
  if (own?.earId && selected?.earId === own.earId) {
    selected = null;
    selectedArt = null;
    mix = 0;
  }
  previewOwn(result);
  appliedOwnArt = ownArt;
  status('code-status', messageKey);
  get('own-badge').textContent = result ? tr('ownReady') : '';
  get('listen-own').hidden = !result;
  refreshPicker();
  refreshComparison();
  if (result?.earId) status('feed-status', 'qrReady');
}

const qrCode = parseMobileCode(queryParams.get('code') ?? '')?.code ?? null;
const qrHue = (() => {
  const raw = queryParams.get('hue'), n = Number(raw);
  return raw !== null && raw !== '' && Number.isFinite(n) && n >= 0 && n <= 360 ? n : null;
})();
function useInput(commit = false) {
  const result = parseMobileCode(input.value);
  if (result && qrHue !== null && result.code === qrCode) result.profile.hueDeg = qrHue;
  if (commit) {
    if (!result) { status('code-status', 'codeInvalid'); return false; }
    input.value = result.code;
    setOwn(result, 'codeDrawn');
    return true;
  }
  // 편집 중에는 마지막으로 적용된 청취 설정을 유지하고 그림만 미리 보여준다.
  if (result) previewOwn(result);
  get('listen-own').hidden = !own || result?.code !== own.code;
  status('code-status', result ? 'draftReady' : '');
  return !!result;
}
input.addEventListener('input', () => { inputRevision++; useInput(); });
get('code-form').addEventListener('submit', event => {
  event.preventDefault();
  inputRevision++;
  if (!(own?.earId && input.value === own.code) && !useInput(true)) return;
  dialog.close();
  refreshComparison();
  startPlayback();
});

function sizeOwnDialog() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  dialog.style.setProperty('--dialog-height', `${Math.max(120, viewport.height - 24)}px`);
  dialog.style.setProperty('--viewport-top', `${viewport.offsetTop}px`);
}
function openOwn() {
  if (dialog.open) return;
  sizeOwnDialog();
  dialog.showModal();
}
window.visualViewport?.addEventListener('resize', sizeOwnDialog);
window.visualViewport?.addEventListener('scroll', sizeOwnDialog);
get('open-own').addEventListener('click', openOwn);
get('enter-code').addEventListener('click', openOwn);
get('close-own').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  input.value = own?.code ?? '';
  previewOwn(own);
  get('listen-own').hidden = !own;
});
// '내 귀로 듣기': 슬라이더를 내 귀 쪽으로만 옮김. 타워에서 골라 둔 동물 귀는 그대로 둬서 슬라이더로 바로 다시 비교할 수 있게
// (12/07 (2차) 사용자 제보: 예전엔 고른 귀가 지워져 타워에서 다시 골라야 했음)
get('listen-own').addEventListener('click', () => {
  if (!own) return;
  mix = 0;
  dialog.close();
  refreshPicker();
  refreshComparison();
  startPlayback();
});

function refreshPicker() {
  const picker = get('ear-picker');
  const ears = visibleEars.filter(ear => ear.earId !== own?.earId);
  if (selected && !ears.some(ear => ear.earId === selected.earId)) ears.unshift(selected);
  const signature = JSON.stringify([mobileLang, own?.earId, selected?.earId,
    ...ears.map(ear => [ear.earId, ear.code])]);
  // 목록 갱신 때문에 휴대폰의 선택창이나 키보드 탐색이 닫히지 않게 한다.
  if (signature === pickerSignature || document.activeElement === picker) return;
  pickerSignature = signature;
  const options = [new Option(tr('pickPrompt'), '')];
  for (const ear of ears) options.push(new Option(`${earLabel(ear)} · ${ear.code}`, ear.earId));
  picker.replaceChildren(...options);
  picker.value = selected?.earId ?? '';
  picker.disabled = ears.length === 0;
}
get('ear-picker').addEventListener('change', event => selectMobileEar(event.target.value));
get('ear-picker').addEventListener('blur', refreshPicker);

function selectMobileEar(id) {
  if (id === own?.earId) { openOwn(); return; }
  const ear = visibleEars.find(item => item.earId === id) || (selected?.earId === id ? selected : null);
  if (!ear) return;
  selected = ear;
  selectedArt = new SnailArt(mapProfile(ear.profile, ear.v ?? ear.codeVersion), 0, performance.now());
  mix = 1;
  refreshPicker();
  refreshComparison();
  // 처음 탭할 때 재생 권한을 확보한다. 다른 귀를 고를 때는 같은 곡의 위치를 유지한다.
  startPlayback();
  get('listen').scrollIntoView({ block: 'nearest' });
  get('selected-name').focus({ preventScroll: true });
}
function showEars(list) {
  visibleEars = list.filter(ear => ear.hidden !== true && ear.profile && typeof ear.code === 'string' && ear.code);
  syncMobileTower(visibleEars);
  // 최근 목록에서 밀려나도 듣고 있는 귀의 프로필은 세션에 유지한다.
  refreshPicker();
  status('feed-status', visibleEars.length ? (own?.earId ? 'qrReady' : '') : 'feedEmpty');
}

function refreshComparison() {
  if (!selected) mix = 0;
  else if (!own) mix = 1;
  get('listen').hidden = !selected && !own;
  get('mix-control').hidden = !own || !selected;
  const slider = get('ear-mix');
  slider.disabled = !own || !selected;
  slider.value = String(mix);
  play.disabled = !own && !selected;
  get('enter-code').hidden = !!own;
  comparison.configure(own?.profile, selected?.profile, mix);
  const ear = own && (!selected || mix < 0.5) ? own : (selected || own); // 지금 더 크게 들리는 쪽의 이름
  get('selected-name').textContent = ear ? earLabel(ear) : '';
  get('selected-code').textContent = ear?.code ?? '';
  const otherName = selected ? earLabel(selected) : tr('otherEar');
  get('other-ear-label').textContent = otherName;
  slider.setAttribute('aria-valuetext', tr('mixValue')(tr('myEar'), otherName, Math.round(mix * 100)));
  updatePlayback();
}
get('ear-mix').addEventListener('input', event => {
  mix = Number(event.target.value);
  refreshComparison();
});

function setTrack() {
  trackReady = false;
  seek.value = 0;
  player.src = `mobile/audio/${TRACKS[trackIndex].file}.m4a`;
  updatePlayback();
}
function formatTime(seconds) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
function updatePlayback() {
  const hasDuration = trackReady && Number.isFinite(player.duration) && player.duration > 0;
  seek.disabled = play.disabled || !hasDuration;
  seek.max = hasDuration ? player.duration : 0;
  seek.value = hasDuration ? player.currentTime : 0;
  const elapsed = formatTime(Number(seek.value));
  get('elapsed').textContent = elapsed;
  get('duration').textContent = hasDuration ? formatTime(player.duration) : '–:––';
  get('track-title').textContent = tr(TRACKS[trackIndex].key);
  seek.setAttribute('aria-valuetext', hasDuration ? `${elapsed} / ${formatTime(player.duration)}` : elapsed);
  play.textContent = sequenceFinished ? tr('replay') : buffering
    ? tr('loading') : player.paused ? tr('play') : tr('pause');
}
function startPlayback() {
  if (play.disabled) return;
  if (sequenceFinished) { trackIndex = 0; sequenceFinished = false; setTrack(); }
  if (!player.getAttribute('src')) setTrack();
  else if (player.error) {
    trackReady = false;
    player.load();
  }
  const request = ++playbackRequest;
  buffering = true;
  status('audio-status', 'buffering');
  updatePlayback();
  try {
    comparison.play().then(() => {
      if (request !== playbackRequest || player.paused) return;
      buffering = false;
      status('audio-status', '');
      updatePlayback();
    }).catch(error => { if (request === playbackRequest) playbackError(error); });
  } catch (error) { playbackError(error); }
}
function playbackError(error) {
  if (error?.name === 'AbortError') return;
  playbackRequest++;
  buffering = false;
  if (!player.paused) player.pause();
  updatePlayback();
  status('audio-status', 'audioError');
}
play.addEventListener('click', () => {
  if (buffering || !player.paused) {
    playbackRequest++;
    buffering = false;
    player.pause();
    status('audio-status', '');
    updatePlayback();
  } else startPlayback();
});
seek.addEventListener('input', () => {
  if (!seek.disabled) {
    player.currentTime = Number(seek.value);
    if (sequenceFinished && player.currentTime < player.duration) {
      sequenceFinished = false;
      status('audio-status', '');
    }
  }
  updatePlayback();
});
player.addEventListener('ended', () => {
  if (trackIndex + 1 < TRACKS.length) {
    trackIndex++;
    setTrack();
    startPlayback();
  } else {
    sequenceFinished = true;
    updatePlayback();
    status('audio-status', 'finished');
  }
});
player.addEventListener('waiting', () => {
  if (player.paused) return;
  buffering = true;
  status('audio-status', 'buffering');
  updatePlayback();
});
player.addEventListener('playing', () => {
  buffering = false;
  status('audio-status', '');
  updatePlayback();
});
player.addEventListener('loadedmetadata', () => {
  trackReady = true;
  updatePlayback();
});
player.addEventListener('pause', () => {
  playbackRequest++;
  buffering = false;
  if (get('audio-status').dataset.key === 'buffering') status('audio-status', '');
  updatePlayback();
});
for (const event of ['durationchange', 'timeupdate', 'play']) player.addEventListener(event, updatePlayback);
player.addEventListener('emptied', () => { trackReady = false; updatePlayback(); });
player.addEventListener('error', () => playbackError());
window.addEventListener('hearinginterrupted', () => {
  playbackRequest++;
  buffering = false;
  if (!player.paused) player.pause();
  updatePlayback();
  status('audio-status', 'interrupted');
});

async function loadGalleryAndQR() {
  const id = queryParams.get('ear');
  const fallback = queryParams.get('code');
  if (fallback) {
    input.value = fallback.slice(0, input.maxLength);
    useInput(true);
  }
  const validId = window.EarSchema.ID_PATTERN.test(id ?? '');
  const revision = inputRevision;
  if (validId) status('code-status', 'qrLoading');
  else if (id && !own) status('code-status', 'qrCheck');

  if (isMock) {
    let mockEars = [];
    window.svartFeed.startFeed({
      onInitial(list) { mockEars = list; showEars(mockEars); },
      onArrive(ear) { mockEars = [ear, ...mockEars].slice(0, 24); showEars(mockEars); },
    });
    if (validId) status('code-status', 'qrMock');
    return;
  }

  try {
    const [{ db }, firestore] = await Promise.all([
      window._initFirebase(),
      import(`${window.FIREBASE_BASE}/firebase-firestore.js`),
    ]);
    const ears = firestore.collection(db, 'ears');
    const recent = firestore.query(ears, firestore.where('hidden', '==', false),
      firestore.orderBy('createdAt', 'desc'), firestore.limit(24));
    firestore.onSnapshot(recent, snapshot => {
      const list = snapshot.docs.map(doc => ({ ...doc.data(), earId: doc.id }));
      showEars(list);
      // QR을 스캔한 뒤 업로드가 늦게 끝나도 실제 결과로 갱신한다.
      // 사용자가 직접 코드를 수정했다면 그 입력을 우선한다.
      const result = list.find(ear => ear.earId === id);
      if (validId && inputRevision === revision && own?.earId !== id &&
          result?.hidden === false && result.profile && typeof result.code === 'string' && result.code) {
        input.value = result.code;
        setOwn(result, 'qrLoaded');
      }
    },
      () => status('feed-status', 'feedError'));
    if (!validId) return;
    for (const wait of [0, 750, 1500]) {
      if (wait) await new Promise(resolve => setTimeout(resolve, wait));
      if (revision !== inputRevision || own?.earId === id) return;
      const snapshot = await firestore.getDoc(firestore.doc(ears, id));
      if (revision !== inputRevision || own?.earId === id) return;
      const data = snapshot.data();
      if (data?.hidden === false && data.profile && typeof data.code === 'string' && data.code) {
        input.value = data.code;
        setOwn({ ...data, earId: id }, 'qrLoaded');
        return;
      }
    }
    if (revision === inputRevision && own?.earId !== id) status('code-status', own ? 'qrMissingWithCode' : 'qrMissing');
  } catch {
    if (!visibleEars.length) status('feed-status', 'feedError');
    if (validId && revision === inputRevision && own?.earId !== id) status('code-status', own ? 'qrOfflineWithCode' : 'qrOffline');
  }
}


document.querySelectorAll('[data-lang-option]').forEach(button => button.addEventListener('click', () => setMobileLang(button.dataset.langOption)));
window.addEventListener('mobilelangchange', () => {
  for (const id of ['code-status', 'feed-status', 'audio-status']) status(id, get(id).dataset.key);
  previewOwn(own);
  get('own-badge').textContent = own ? tr('ownReady') : '';
  refreshPicker();
  refreshComparison();
});
applyStaticCopy();
status('feed-status', 'feedLoading');
refreshComparison();
loadGalleryAndQR();
requestAnimationFrame(paintPreview);
