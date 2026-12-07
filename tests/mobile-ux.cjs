// Run from the repository with node --experimental-vm-modules tests/mobile-ux.cjs.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync('index.html', 'utf8');
const ids = [...html.matchAll(/id="([^"]+)"/g)].map(match => match[1]);

class Element {
  constructor() {
    this.listeners = {};
    this.dataset = {};
    this.attributes = {};
    this.value = '';
    this.textContent = '';
    this.paused = true;
    this.duration = 42;
    this.currentTime = 0;
    this.maxLength = 32;
    this.open = false;
  }
  addEventListener(name, fn) { (this.listeners[name] ??= []).push(fn); }
  fire(name, values = {}) { for (const fn of this.listeners[name] ?? []) fn({ target: this, preventDefault() {}, ...values }); }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this[name] || null; }
  replaceChildren(...values) { this.options = values; }
  scrollIntoView() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.fire('close'); }
  getContext() { return {}; }
  focus() { this.focused = true; }
  load() { this.loads = (this.loads ?? 0) + 1; this.error = null; this.fire('emptied'); }
  play() {
    this.plays = (this.plays ?? 0) + 1;
    if (this.rejectPlay) return Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
    this.paused = false;
    this.ended = false;
    this.fire('play');
    this.fire('playing');
    return Promise.resolve();
  }
  pause() { this.paused = true; this.fire('pause'); }
}
class AudioContext {
  constructor() { this.sampleRate = 48000; this.currentTime = 0; this.destination = {}; this.listeners = {}; }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  createBiquadFilter() { return { frequency: {}, gain: {}, Q: {}, connect() {}, getFrequencyResponse(_, mag) { mag.fill(1); } }; }
  createGain() { return { connect() {}, gain: { value: 0, setTargetAtTime(value) { this.value = value; } } }; }
  createMediaElementSource() { return { connect() {} }; }
  createDynamicsCompressor() { const p = () => ({ value: 0 }); return { connect() {}, threshold: p(), knee: p(), ratio: p(), attack: p(), release: p() }; }
  resume() { return Promise.resolve(); }
}
const ear = (id, lowDb = 0) => ({ earId: id, code: 'AEE-CRB(14.0k/6)', hidden: false, v: 2,
  profile: { register: 'MID', lowDb, highDb: 0, maxFreqHz: 14000 } });
const ownEar = ear('ABCDEFGHJK', 5.3);
const otherEar = ear('BCDEFGHJKL', -3);
async function setup(search, qrRecord = ownEar) {
  const elements = new Map(ids.map(id => [id, new Element()]));
  const document = {
    documentElement: {}, hidden: false,
    getElementById(id) { assert(elements.has(id), 'missing DOM id ' + id); return elements.get(id); },
    querySelectorAll() { return []; },
  };
  const windowListeners = {};
  const window = {
    AudioContext, addEventListener(name, fn) { windowListeners[name] = fn; },
    dispatchEvent(event) { windowListeners[event.type]?.(event); }, FIREBASE_BASE: 'test',
    _initFirebase: async () => ({ db: {} }),
    svartFeed: { startFeed(hooks) { hooks.onInitial([otherEar]); } },
  };
  const context = vm.createContext({
    document, window, Option: function(text, value) { this.text = text; this.value = value; },
    URLSearchParams, location: { search }, performance: { now: () => 0 },
    Event: class { constructor(type) { this.type = type; } }, requestAnimationFrame() { return 1; }, syncMobileTower(ears) { context.lastTowerEars = ears; },
    SnailArt: class {}, setTimeout, console, assert,
  });
  const api = {
    collection: () => ({}), query: () => ({}), where() {}, orderBy() {}, limit() {},
    onSnapshot(_, callback) {
      context.deliverRecent = list => callback({ docs: list.map(data => ({ id: data.earId, data: () => data })) });
      context.deliverRecent([otherEar]);
    },
    doc(_, id) { return id; }, getDoc: async () => typeof qrRecord === 'function' ? qrRecord() : ({ data: () => qrRecord }),
  };
  const module = new vm.SyntheticModule(Object.keys(api), function() {
    for (const [key, value] of Object.entries(api)) this.setExport(key, value);
  }, { context });
  await module.link(() => {}); await module.evaluate();
  for (const file of ['cloud/schema.js', 'cloud/snailAnimal.js', 'mapping.js', 'mobile/i18n.js',
    'mobile/ear-code.js', 'mobile/audio.js', 'mobile/mobile.js']) {
    new vm.Script(fs.readFileSync(file, 'utf8'), {
      filename: file, importModuleDynamically: async () => module,
    }).runInContext(context);
  }
  await new Promise(resolve => setImmediate(resolve));
  return { elements, context, run: source => vm.runInContext(source, context) };
}
(async () => {
  const anon = await setup('?mock=1');
  anon.run(`
    assert.equal(own, null);
    selectMobileEar('BCDEFGHJKL');
    assert.equal(player.paused, false);
    assert.equal(trackIndex, 0);
    assert.equal(player.src, 'mobile/audio/wonwoori.m4a');
    assert.equal(get('mix-control').hidden, true);
    player.currentTime = 17;
    const pinned = selected;
    showEars([]);
    assert.equal(selected, pinned);
    assert.equal(player.currentTime, 17);
    assert.equal(player.paused, false);
    assert.equal(get('ear-picker').value, pinned.earId);
  `);
  const qr = await setup('?ear=ABCDEFGHJK&code=AEE-CRB%2814.0k%2F6%29&lang=en');
  qr.run(`
    assert.equal(own.profile.lowDb, 5.3);
    assert.equal(mobileLang, 'en');
    assert.equal(player.paused, true, 'QR load waits for tap');
    selectMobileEar('BCDEFGHJKL');
    player.currentTime = 13.2;
    mix = 0.5;
    refreshComparison();
    assert.equal(comparison.chains.own.mix.gain.value + comparison.chains.other.mix.gain.value, 1);
    // 12/07 (2차) 볼륨: 귀마다 −40~0 dB → −6~+6 dB로 맵핑(12/07 (3차), 처음엔 ±4), 내 귀 0 dB, 다른 귀 = 맵핑 차이(최대 ±4 dB), 모르면 0 dB
    const vdb = () => [comparison.chains.own.volume.gain.value, comparison.chains.other.volume.gain.value].map(g => Math.round(20 * Math.log10(g) * 10) / 10);
    assert.ok(Math.abs(parseMobileCode('AEE-CRB(14.0k/6)').profile.volDb - (-40 * (1 - 6 / 9))) < 1e-9, 'code digit 6 → volDb');
    const ownVol = own.profile.volDb = -13.3; // 클라우드 문서의 volDb
    assert.deepEqual(vdb(), [0, 0], 'other ear without volDb plays at 0 dB');
    selected.profile.volDb = ownVol - 20; refreshComparison();
    assert.deepEqual(vdb(), [0, -6], '20 dB quieter ear → mapped −6 dB');
    selected.profile.volDb = 0; refreshComparison();
    assert.deepEqual(vdb(), [0, 4], 'loudest ear: +6 − (+2.01) dB');
    selected.profile.volDb = ownVol + 5; refreshComparison();
    assert.deepEqual(vdb(), [0, 1.5]);
    own.profile.volDb = -40; selected.profile.volDb = 0; refreshComparison();
    assert.deepEqual(vdb(), [0, 6], 'extremes differ by at most 6 dB');
    own.profile.volDb = ownVol;
    assert.deepEqual(JSON.parse(JSON.stringify(earVolumeGains(null, { volDb: -30 }))), { own: 1, other: 1 }, 'no own ear → 0 dB');
    delete selected.profile.volDb; delete own.profile.volDb; refreshComparison();
    const applied = own;
    input.value = 'A';
    input.fire('input');
    assert.equal(own, applied, 'partial editing preserves loaded hearing');
    input.value = 'IWS-RLF';
    input.fire('input');
    assert.equal(own, applied, 'preview does not replace loaded hearing');
    assert.equal(player.currentTime, 13.2);
    showEars([{earId:'CDEFGHJKLM', code:'AEE-CRB', profile:{register:'MID'}, v:2}]);
    selectMobileEar('CDEFGHJKLM');
    assert.equal(player.currentTime, 13.2, 'changing ears preserves playhead');
    // 12/07 (2차): '내 귀로 듣기'는 슬라이더만 내 귀 쪽으로, 골라 둔 동물 귀는 그대로 (예전엔 지워져 다시 골라야 했음)
    const picked = selected;
    document.getElementById('listen-own').fire('click');
    assert.equal(selected, picked, 'listen-own keeps the picked ear');
    assert.equal(mix, 0, 'listen-own moves the slider to my ear');
    assert.equal(document.getElementById('ear-mix').disabled, false, 'comparison slider stays usable');
    assert.equal(document.getElementById('selected-name').textContent, earLabel(own), 'name follows the louder side (mine)');
    document.getElementById('ear-mix').value = '1'; document.getElementById('ear-mix').fire('input');
    assert.equal(mix, 1); assert.equal(document.getElementById('selected-name').textContent, earLabel(picked), 'sliding back hears the picked ear again');
    const expected = ['felix', 'collab', 'water', 'train-go', 'car-move'];
    for (const file of expected) {
      player.paused = true;
      player.ended = true;
      player.fire('ended');
      assert.equal(player.src, 'mobile/audio/' + file + '.m4a');
      assert.equal(player.paused, false);
    }
    player.paused = true;
    player.ended = true;
    player.fire('ended');
    assert.equal(sequenceFinished, true);
    assert.equal(player.paused, true);
    assert.equal(play.textContent, 'Listen again');
    play.fire('click');
    assert.equal(trackIndex, 0);
    assert.equal(player.paused, false);
    play.fire('click');
    assert.equal(player.paused, true);
    get('ear-code').value = 'IWS-RLF';
    get('code-form').fire('submit');
    assert.equal(own.code, 'IWS-RLF');
    assert.equal(dialog.open, false);
  `);
  await new Promise(resolve => setImmediate(resolve));
  const blocked = await setup('?mock=1');
  blocked.run(`
    player.rejectPlay = true;
    selectMobileEar('BCDEFGHJKL');
  `);
  await new Promise(resolve => setImmediate(resolve));
  blocked.run(`
    assert.equal(get('audio-status').dataset.key, 'audioError');
    player.rejectPlay = false;
    play.fire('click');
    assert.equal(player.paused, false);
  `);

  const edge = await setup('?mock=1');
  edge.run(`
    selectMobileEar('BCDEFGHJKL');
    player.fire('loadedmetadata');
    assert.equal(seek.disabled, false);
    player.currentTime = 40;
    player.fire('ended');
    assert.equal(trackIndex, 1);
    assert.equal(seek.disabled, true, 'old duration must not enable seeking in the next track');
    assert.equal(get('elapsed').textContent, '0:00');
    player.fire('loadedmetadata');
    assert.equal(seek.disabled, false);
    player.fire('waiting');
    assert.equal(play.textContent, tr('loading'));
    player.pause();
    assert.equal(play.textContent, tr('play'));
    assert.equal(buffering, false);
    player.fire('waiting');
    assert.equal(buffering, false, 'late waiting events must not undo pause');
    player.error = {code:2};
    play.fire('click');
    assert.equal(player.loads, 1, 'retry must reload failed audio');
    comparison.context.state = 'interrupted';
    comparison.context.listeners.statechange();
    assert.equal(player.paused, true, 'interrupted context needs an explicit resume tap');
    assert.equal(get('audio-status').dataset.key, 'interrupted');
    assert.equal(play.textContent, tr('play'));
    const self = selected;
    self.profile.lowDb = 4.2;
    setOwn(self, 'qrLoaded');
    assert.equal(selected, null, 'late QR result must not compare a person with themselves');
    assert.equal(get('mix-control').hidden, true);
    assert.equal(comparison.own.lowDb, 4.2);
    const applied = own;
    input.value = 'IWS-RLF';
    useInput(false);
    assert.equal(own, applied);
    dialog.fire('close');
    assert.equal(input.value, applied.code, 'cancelled draft restores the applied code');
    selectMobileEar('BCDEFGHJKL');
  `);
  const picker = await setup('?mock=1');
  picker.run(`
    const element = get('ear-picker');
    const initialOptions = element.options;
    refreshPicker();
    assert.equal(element.options, initialOptions, 'stable data keeps existing option nodes');
    document.activeElement = element;
    showEars([{earId:'ZZZZZZZZZZ',profile:{},code:'IWS-RLF'}]);
    assert.equal(element.options, initialOptions, 'feed updates do not replace an open native picker');
    document.activeElement = null;
    element.fire('blur');
    assert.equal(element.options[1].value, 'ZZZZZZZZZZ');
  `);

  const rapid = await setup('?mock=1');
  rapid.run(`
    const requests = [];
    comparison.play = () => new Promise((resolve,reject) => requests.push({resolve,reject}));
    selectMobileEar('BCDEFGHJKL');
    player.paused = false;
    selectMobileEar('BCDEFGHJKL');
    requests[0].reject(new Error('stale failure'));
    requests[1].resolve();
  `);
  await new Promise(resolve => setImmediate(resolve));
  rapid.run(`
    assert.equal(player.paused, false, 'late failure from a previous tap must not stop current playback');
    assert.notEqual(get('audio-status').dataset.key, 'audioError');
    startPlayback();
    play.fire('click');
    requests[2].resolve();
  `);
  await new Promise(resolve => setImmediate(resolve));
  rapid.run(`
    assert.equal(player.paused, true, 'play resolving late must not undo a requested pause');
    assert.equal(buffering, false);
    for (const match of ${JSON.stringify([...html.matchAll(/data-i18n(?:-aria)?="([^"]+)"/g)].map(m=>m[1]))}) {
      assert.notEqual(MOBILE_COPY.ko[match], undefined, 'missing Korean text ' + match);
      assert.notEqual(MOBILE_COPY.en[match], undefined, 'missing English text ' + match);
    }
    for (const code of ['IWS-RLF(7.9k/6)','IWS-RLF(20.1k/6)','XXX-XXX']) assert.equal(parseMobileCode(code), null);
    assert.equal(parseMobileCode(' iws rlf ').code, 'IWS-RLF');
  `);

  const delayed = await setup('?ear=ABCDEFGHJK&code=AEE-CRB%2814.0k%2F6%29', null);
  await new Promise(resolve => setTimeout(resolve, 2400));
  delayed.run(`
    assert.equal(own.earId, undefined, 'missing QR result uses the code approximation');
  `);
  delayed.context.deliverRecent([ownEar, otherEar]);
  delayed.run(`
    assert.equal(own.earId, 'ABCDEFGHJK', 'late upload hydrates QR result after direct retries finish');
    assert.equal(own.profile.lowDb, 5.3);
    assert.equal(get('code-status').dataset.key, 'qrLoaded');
  `);
  const edited = await setup('?ear=ABCDEFGHJK&code=AEE-CRB%2814.0k%2F6%29', null);
  edited.run(`
    input.value = 'IWS-RLF';
    input.fire('input');
    get('code-form').fire('submit');
    assert.equal(own.code, 'IWS-RLF');
  `);
  edited.context.deliverRecent([ownEar, otherEar]);
  edited.run(`
    assert.equal(own.code, 'IWS-RLF', 'late QR upload does not overwrite a manually applied code');
  `);

  let failDirectQR;
  const pendingQR = new Promise((resolve, reject) => { failDirectQR = reject; });
  const recoveredQR = await setup('?ear=ABCDEFGHJK&code=AEE-CRB%2814.0k%2F6%29', () => pendingQR);
  recoveredQR.context.deliverRecent([ownEar, otherEar]);
  failDirectQR(new Error('late read failure'));
  await new Promise(resolve => setImmediate(resolve));
  recoveredQR.run(`
    assert.equal(own.earId, 'ABCDEFGHJK');
    assert.equal(get('code-status').dataset.key, 'qrLoaded', 'a late direct-read failure must not replace a successful live QR result');
    selectMobileEar('BCDEFGHJKL');
    trackIndex = TRACKS.length - 1;
    sequenceFinished = true;
    player.paused = true;
    player.ended = true;
    player.fire('loadedmetadata');
    seek.value = 10;
    seek.fire('input');
    assert.equal(sequenceFinished, false);
    play.fire('click');
    assert.equal(trackIndex, TRACKS.length - 1, 'seeking back from the end resumes the last track');
    assert.equal(player.currentTime, 10);
  `);
  for (const file of ['wonwoori','felix','collab','water','train-go','car-move']) assert(fs.existsSync('mobile/audio/' + file + '.m4a'));
  assert(!html.includes('id="track"') && !html.includes('id="ears"') && !html.includes('animal-chips'));
  console.log('PASS stale play/pause promises, translations, invalid codes, retry reload, interrupted audio, metadata reset, paused buffering, self QR, draft cancel, stable native picker, tap playback, six-track sequence, QR profile, stable comparison, unity mixing, code editing, autoplay retry and DOM bindings');
})().catch(error => { console.error(error); process.exitCode = 1; });
