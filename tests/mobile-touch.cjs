// Pointer state tests for the mobile adapter. No physical browser is emulated here.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const listeners = {}, windowListeners = {}, documentListeners = {};
let taps = 0;
const canvas = {
  setAttribute() {}, setPointerCapture() {},
  addEventListener(name, fn) { listeners[name] = fn; },
  getBoundingClientRect() { return { left: 0, top: 0, width: 360, height: 400 }; },
};
const host = { clientWidth: 360, clientHeight: 400 };
const dialog = { open: false };
const document = {
  hidden: false,
  getElementById: () => host,
  querySelector: selector => selector === '#own-dialog' ? dialog : canvas,
  addEventListener(name, fn) { documentListeners[name] = fn; },
};
let observer;
const window = {
  devicePixelRatio: 3,
  matchMedia: () => ({ matches: false }),
  addEventListener(name, fn) { windowListeners[name] = fn; },
  ResizeObserver: true,
};
const context = vm.createContext({
  CFG: {}, SNAIL_PERF: {}, PERF: {}, location: { search: '' }, URLSearchParams, window, document,
  snails: [{id:'peer', box:[92,120,42,32], reveal:1, hidden:false}],
  orbitOn: true, camA: 1, width: 360, height: 400, pressOnCanvas: false,
  frameRate() {}, selectMobileEar() { taps++; },
  ResizeObserver: class { constructor(fn) { observer = fn; } observe() {} },
  resizeCanvas(w,h) { context.width=w; context.height=h; },
});
vm.runInContext(fs.readFileSync('mobile/tower-view.js', 'utf8'), context);
// Initial adapter sync would replace the supplied test snail. Add it after initialization.
vm.runInContext('window.towerReady(); snails = [{id:"peer",box:[92,120,42,32],reveal:1,hidden:false}];', context);
const point = (x=113,y=136,id=1,primary=true) => ({clientX:x,clientY:y,pointerId:id,isPrimary:primary,button:0});
listeners.pointerdown(point()); listeners.pointerup(point()); assert.equal(taps,1);
listeners.pointerdown(point()); listeners.pointermove(point(140)); listeners.pointerup(point(140));
assert.equal(taps,1); assert(context.camA < 1, 'right drag turns front toward right');
const rotated = context.camA;
listeners.pointerdown(point()); listeners.pointermove(point(115,170)); listeners.pointerup(point(115,170));
assert.equal(taps,1); assert.equal(context.camA,rotated);
listeners.pointerdown(point()); listeners.pointerdown(point(120,140,2,false)); listeners.pointerup(point());
assert.equal(taps,1,'pinch must not become tap');
listeners.pointerdown(point()); listeners.pointercancel(point()); listeners.pointerup(point()); assert.equal(taps,1);
listeners.pointerdown(point()); windowListeners.blur(); listeners.pointerup(point()); assert.equal(taps,1);
listeners.pointerdown(point()); document.hidden=true; documentListeners.visibilitychange(); listeners.pointerup(point()); assert.equal(taps,1);
document.hidden=false;
dialog.open=true; listeners.pointerdown(point()); listeners.pointerup(point()); assert.equal(taps,1);
dialog.open=false;
listeners.pointerdown(point());
host.clientWidth=400; host.clientHeight=360; observer(); listeners.pointerup(point());
assert.equal(taps,1); assert.equal(context.width,400); assert.equal(context.height,360);
assert.equal(context.snails[0].box,null);
console.log('PASS tap, direction, vertical scroll, pinch, cancelled gesture, app switch, modal and orientation resize');
