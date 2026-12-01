'use strict';

// 전시장 타워 렌더러에 모바일에서 이미 받아온 달팽이 목록을 연결한다.
CFG.DEFAULT_CONTROLS = false;
CFG.VIEW_SIZE = 690;
CFG.LABELS = false;
CFG.TEXT_SCALE = 1;
CFG.BOXES = false;
CFG.PART_MESH = 0; // 다변기 STL 부품(11/22): 휴대폰에서는 삼각형 결 없이 윤곽선만 (가볍게, 사용자 선택)

// 11/26 휴대폰 최적화 (TV 저사양 모드 ?lite=1과 같은 방법). 주소에 같은 이름을 붙이면 그 값이 우선.
{
  const q = new URLSearchParams(location.search);
  if (!q.has('loop')) SNAIL_PERF.loopFrames = 16;        // 달팽이 움직임 16장만 그려 두고 앞뒤로 되풀이
  if (!q.has('spritems')) SNAIL_PERF.frameMs = 150;
  if (!q.has('blur')) SNAIL_PERF.blur = false;           // shadowBlur 대신 넓은 반투명 선
  if (!q.has('wideglow')) PERF.WIDE_GLOW = false;
  if (!q.has('halo')) PERF.HALO = 0;
  if (!q.has('dpr')) PERF.DPR = Math.min(window.devicePixelRatio || 1, 1.5);
}

let towerEars = [];
let towerIsReady = false;
let towerHasEars = false;

function syncMobileTower(ears) {
  towerEars = ears;
  if (!towerIsReady) return;
  const ids = new Set(ears.map(ear => ear.earId));
  snails = snails.filter(snail => ids.has(snail.id));
  const current = new Set(snails.map(snail => snail.id));
  for (const ear of ears) {
    if (current.has(ear.earId)) continue;
    const now = millis();
    const art = new SnailArt(mapProfile(ear.profile, ear.v ?? ear.codeVersion), random(60), now);
    const hz = profileNumber(ear.profile.maxFreqHz, 8000, 20000, 14000);
    const snail = addSnail(hz, art.canvas, ear.earId, towerHasEars);
    snail.art = art;
    snail.code = ear.code;
    snail.sz = 1;
  }
  if (ears.length) towerHasEars = true;
}

function towerSnailAt(x, y) {
  let best = null;
  let bestDistance = Infinity;
  for (const snail of snails) {
    if (!snail.box || snail.hidden || snail.reveal < 0.75) continue;
    const [left, top, width, height] = snail.box;
    const cx = left + width / 2;
    const cy = top + height / 2;
    if (Math.abs(x - cx) > Math.max(22, width / 2) || Math.abs(y - cy) > Math.max(22, height / 2)) continue;
    const distance = (x - cx) ** 2 + (y - cy) ** 2;
    if (distance < bestDistance) {
      best = snail;
      bestDistance = distance;
    }
  }
  return best;
}

window.towerReady = function () {
  towerIsReady = true;
  frameRate(30);
  orbitOn = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  syncMobileTower(towerEars);
  const canvas = document.querySelector('#stage canvas');
  canvas.setAttribute('aria-hidden', 'true'); // 키보드·스크린 리더에서는 바로 아래 목록을 사용
  let gesture = null;

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary) {
      gesture = null;
      pressOnCanvas = false;
      return;
    }
    if (event.button !== 0 || document.querySelector('#own-dialog')?.open) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, axis: null };
    canvas.setPointerCapture(event.pointerId);
    pressOnCanvas = true;
  });
  canvas.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (!gesture.axis && Math.hypot(dx, dy) > 8) {
      gesture.axis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
    }
    // 투영에서 카메라 각을 줄이면 타워 앞쪽이 오른쪽으로 이동한다.
    if (gesture.axis === 'horizontal') camA -= (event.clientX - gesture.lastX) * 0.012;
    gesture.lastX = event.clientX;
  });
  canvas.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const tapped = !gesture.axis && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) <= 8;
    gesture = null;
    pressOnCanvas = false;
    if (!tapped) return;
    const rect = canvas.getBoundingClientRect();
    const snail = towerSnailAt((event.clientX - rect.left) * width / rect.width,
      (event.clientY - rect.top) * height / rect.height);
    if (snail) selectMobileEar(snail.id);
  });
  function cancelGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    gesture = null;
    pressOnCanvas = false;
  }
  if ('ResizeObserver' in window) {
    const host = document.getElementById('stage');
    const observer = new ResizeObserver(() => {
      const w = host.clientWidth, h = host.clientHeight;
      if (w < 1 || h < 1 || (w === width && h === height)) return;
      gesture = null;
      pressOnCanvas = false;
      snails.forEach(snail => { snail.box = null; });
      resizeCanvas(w, h);
    });
    observer.observe(host);
  }
  canvas.addEventListener('pointercancel', cancelGesture);
  window.addEventListener('blur', () => { gesture = null; pressOnCanvas = false; });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { gesture = null; pressOnCanvas = false; }
  });
  canvas.addEventListener('lostpointercapture', cancelGesture);
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) loop(); else noLoop(); });
    observer.observe(canvas);
  }
};
