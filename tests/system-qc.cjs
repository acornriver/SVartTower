// Cross-repository, offline QC. Run with node --experimental-vm-modules tests/system-qc.cjs.
// Browser/device, Firebase rules and actual sound are outside this VM test.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { webcrypto } = require('node:crypto');
const towerRoot = path.resolve(__dirname, '..');
const svartCheckout = path.resolve(towerRoot, '../SVart');
const svartRoot = path.resolve(process.env.SVART_QC_ROOT || svartCheckout);
const source = (root, file) => fs.readFileSync(path.join(root, file), 'utf8');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('PASS ' + name); }
const shared = { window: {}, URLSearchParams, URL };
vm.createContext(shared);
for (const [root,file] of [[svartRoot,'earCode.js'],[svartRoot,'cloud/schema.js'],
  [towerRoot,'mapping.js'],[towerRoot,'mobile/ear-code.js'],[svartRoot,'tour.js']]) {
  vm.runInContext(source(root,file), shared, { filename:file });
}
check('shared cloud modules match canonical SVart', () => {
  const prefix = '// Mirrored from SVart/cloud (schema v2). Update SVart first, then run scripts/sync-tower-cloud.py.\n';
  for (const file of ['schema.js','config.js','firebase.js','feed.js','snailAnimal.js']) {
    assert.equal(source(towerRoot,'cloud/'+file), prefix+source(svartRoot,'cloud/'+file));
  }
});
check('project JavaScript syntax', () => {
  let filesChecked = 0;
  for (const [root, checkout] of [[svartRoot, svartCheckout], [towerRoot, towerRoot]]) {
    const files = execFileSync('git',['ls-files','*.js','*.mjs','*.cjs'],{cwd:checkout,encoding:'utf8'}).trim().split('\n');
    for (const file of files.filter(file => file && !/^(lib|ref)\//.test(file))) {
      execFileSync(process.execPath,['--check',path.join(root,file)],{stdio:'pipe'});
      filesChecked++;
    }
  }
  console.log('  ' + filesChecked + ' tracked scripts');
});
check('entry pages resolve local scripts and styles', () => {
  for (const [root,entry] of [[svartRoot,'index.html'],[towerRoot,'index.html'],[towerRoot,'wall/index.html']]) {
    const html = source(root,entry);
    for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const url = match[1].split(/[?#]/)[0];
      if (!url || /^(https?:|data:|\/)/.test(url)) continue;
      assert(fs.existsSync(path.resolve(root,path.dirname(entry),url)), entry+' -> '+url);
    }
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(new Set(ids).size, ids.length, entry+' duplicate ids');
  }
});
check('64,800 generated v2 code combinations parse on mobile', () => {
  vm.runInContext(`
    let count = 0;
    for (const register of ['LOW','MID','HIGH'])
    for (const low of [-8,0,8]) for (const high of [-8,0,8])
    for (const centerImage of ['L','C','R',null])
    for (const dominantEar of ['LEFT','RIGHT',null])
    for (const pitchMode of ['F','B','H',null])
    for (const maxFreqHz of [8000,13200,18000,20000,null])
    for (let volume=0;volume<10;volume++) {
      const result = {
        userEQProfile: {masterVolume:digitToVolume(volume),lowShelf:{gain:low},highShelf:{gain:high},registerPeak:{register}},
        psychoProfile:{centerImage,dominantEar,pitchMode,maxFreqHz},
      };
      const document = window.EarSchema.buildDoc(result,'ABCDEFGHJK');
      const parsed = parseMobileCode(document.code);
      if (!parsed || parsed.profile.register !== register || parsed.profile.lowDb !== low ||
          parsed.profile.highDb !== high || parsed.profile.dominantEar !== dominantEar ||
          parsed.profile.maxFreqHz !== maxFreqHz || parsed.profile.pitchMode !== pitchMode) {
        throw Error('contract mismatch: '+document.code);
      }
      count++;
    }
    if(count !== 64800) throw Error('wrong combination count '+count);
  `, shared);
});
check('canonical QR URL preserves code, language, hue and missing-ID fallback', () => {
  for (const lang of ['ko','en']) {
    shared.window.CloudConfig = { MOBILE_URL:'https://allearsare.love/' };
    shared.window.GlobalState = {lang};
    const url = vm.runInContext("towerMobileUrl('ABCDEFGHJK','IWS-RLF(13.2k/6)',211)",shared);
    const parsed = new URL(url);
    assert.equal(parsed.origin,'https://allearsare.love');
    assert.equal(parsed.searchParams.get('ear'),'ABCDEFGHJK');
    assert.equal(parsed.searchParams.get('code'),'IWS-RLF(13.2k/6)');
    assert.equal(parsed.searchParams.get('hue'),'211');
    assert.equal(parsed.searchParams.get('lang'),lang === 'en' ? 'en' : null);
    const fallback = new URL(vm.runInContext("towerMobileUrl(null,'IWS-RLF(13.2k/6)',null)",shared));
    assert.equal(fallback.searchParams.has('ear'),false);
    assert(fallback.searchParams.get('code'));
  }
});
check('shared recordings match; mobile artist tracks keep SVart duration and stereo format', () => {
  const pairs = [['wonwoori','wonwoori/az000'],['felix','felix'],['collab','collab'],
    ['water','water'],['train-go','train-go'],['car-move','car-move']];
  for (const [mobile,svart] of pairs) {
    const mobilePath=path.join(towerRoot,'mobile/audio/'+mobile+'.m4a');
    const svartPath=path.join(svartRoot,'media/audio/'+svart+'.m4a');
    // 12/06: 휴대폰용 6곡은 −18 LUFS·192k로 따로 만듦(SVart scripts/prepare-tower-mobile-audio.py). 형식·길이만 대조
    const probe=file=>JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','a:0',
      '-show_entries','stream=codec_name,channels,duration','-of','json',file],{encoding:'utf8'})).streams[0];
    const a=probe(mobilePath), b=probe(svartPath);
    assert.equal(a.codec_name,b.codec_name,mobile+' codec'); assert.equal(a.channels,2,mobile+' stereo');
    assert(Math.abs(a.duration-b.duration)<2, mobile+' duration '+a.duration+' vs '+b.duration);
  }
  for (let az=0;az<360;az+=10) {
    assert(fs.existsSync(path.join(svartRoot,'media/audio/wonwoori/az'+String(az).padStart(3,'0')+'.m4a')));
  }
});
check('TV first server list removes stale cached documents and keeps live entries', () => {
  const c=vm.createContext({window:{},location:{search:''},document:{},CFG:{MAX_SNAILS:2},snails:[]});
  vm.runInContext(source(towerRoot,'app.js'),c);
  vm.runInContext(`
    onInitial([{earId:'old'},{earId:'keep'},{earId:'pool-old'}]);
    snails.push({ear:buildQueue.shift().ear});
    onInitial([{earId:'keep'},{earId:'new'}]);
    if(knownIds().has('old')||knownIds().has('pool-old')) throw Error('stale cache survives first server snapshot');
    if(!knownIds().has('keep')||!knownIds().has('new')) throw Error('live entries lost');
    if(buildQueue.length !== 2) throw Error('stage not filled');
  `,c);
});
check('removed pending focus target is never promoted into TV display', () => {
  const c=vm.createContext({location:{search:''},URLSearchParams,
    window:{towerOverlay(){},towerKey(){}},snails:[],sstep:()=>1,clampN:x=>x});
  vm.runInContext(source(towerRoot,'focus.js'),c);
  vm.runInContext(`
    focusState.next={id:'removed'};
    focusState.out=0;
    focusUpdate(1,false);
    if(focusState.sn || focusState.next) throw Error('removed snail became focused');
  `,c);
});

check('SVart never sends by itself while the three-track choice is open, then resets', () => {
  // 12/02 여섯 곡 자동 전송 → 12/06 작가 세 곡 뒤 선택지(보내기/계속 감상), 무응답 1분이면 보냄 → 12/07 (3차) 반드시 버튼으로만 보냄
  let now=0, busy=false, sends=0, hidden=0;
  const c=vm.createContext({
    window:{GlobalState:{currentStage:'MUSIC',tour:{},psychoProfile:{}}},
    millis:()=>now,voiceBusy:()=>busy,say(){},voicePlan:()=>[],
    pointer:null,hideTowerCard(){hidden++;},sampleSources:{},sampleLevels:{},
    recordSend(){sends++;},clearTimeout(){},showBackdrop(){},
  });
  vm.runInContext(source(svartRoot,'tour.js'),c);
  vm.runInContext('enterPlace=()=>{tourState().placeAt=millis();}; ensureTourAudio=()=>{}; sendToTower=()=>{tourState().sendAt=millis();recordSend();}; startTour();',c);
  // 12/06: 곡을 다 들어도 바로 보내지 않음. 선택지(choiceAt)를 두고 오래 있어도 보내지 않음
  for (let k=0;k<6;k++) { vm.runInContext(`tourState().completed.push(${k}); updateTour()`,c); assert.equal(sends,0,'sent without the choice'); }
  vm.runInContext('tourState().towerReady=true; tourState().choiceAt=millis(); updateTour()',c);
  now+=59000; vm.runInContext('updateTour()',c); assert.equal(sends,0,'sent before one minute');
  now+=600000; vm.runInContext('updateTour(); updateTour()',c); assert.equal(sends,0,'sent without pressing the button');
  vm.runInContext('stopTour();startTour();',c);
  assert(hidden>=2);
  assert.equal(vm.runInContext('tourState().completed.length',c),0,'next visitor starts with no finished tracks');
});

async function senderContext(storage, options={}) {
  const writes = new Map();
  const timers = new Map();
  let clock=1800000000000, timerId=0, offline=false, initializations=0;
  const fakeDate=class extends Date {static now(){return clock;}};
  const window={
    CloudConfig:{CLOUD_ENABLED:true,FIREBASE_CONFIG:{projectId:'offline-test'},STORE_NAMES:false,APP_VERSION:'2.0.0'},
    _isFirebaseLocalDev:()=>false,FIREBASE_BASE:'test',addEventListener(){},
    _initFirebase:async()=>{initializations++; if(offline) throw Error('offline'); return {db:{}};},
  };
  const localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
  const c=vm.createContext({window,localStorage,crypto:webcrypto,URLSearchParams,Date:fakeDate,
    location:{search:options.dev?'?dev=1':''},console:{warn(){}},
    setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId;},clearTimeout:id=>timers.delete(id)});
  for(const file of ['earCode.js','cloud/schema.js']) vm.runInContext(source(svartRoot,file),c);
  const sdk={
    doc:(_,collection,id)=>id,serverTimestamp:()=>clock,
    setDoc:async(id,value)=>{
      if(offline) throw Error('offline');
      if(writes.has(id)) throw Object.assign(Error('exists'),{code:'permission-denied'});
      writes.set(id,value);
    },
    getDoc:async id=>({exists:()=>writes.has(id),data:()=>writes.get(id)}),
  };
  const module=new vm.SyntheticModule(Object.keys(sdk),function(){for(const [k,v] of Object.entries(sdk))this.setExport(k,v);},{context:c});
  await module.link(()=>{}); await module.evaluate();
  new vm.Script(source(svartRoot,'cloud/send.js'),{importModuleDynamically:async()=>module}).runInContext(c);
  return {c,window,writes,storage,timers,advance:ms=>{clock+=ms;},offline:value=>{offline=value;},count:()=>initializations};
}
(async()=>{
  const storage=new Map();
  const sender=await senderContext(storage);
  const result={lang:'en',userEQProfile:{masterVolume:.1,registerPeak:{register:'MID'},lowShelf:{gain:2},highShelf:{gain:3}},psychoProfile:{maxFreqHz:16000}};
  const id=sender.window.svartCloud.sendEar(result);
  assert.match(id,/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/);
  assert.equal(sender.window.svartCloud.status().pending,1);
  sender.offline(true);
  await sender.window.svartCloud.flush();
  assert.equal(sender.window.svartCloud.status().pending,1);
  assert.equal(JSON.parse(storage.get('svart.outbox.v2'))[0].attempts,1);
  sender.offline(false);sender.advance(60000);
  await Promise.all([sender.window.svartCloud.flush(),sender.window.svartCloud.flush()]);
  assert.equal(sender.writes.size,1);
  assert.equal(sender.window.svartCloud.status().pending,0);
  assert.equal(sender.writes.get(id).name,null);
  passed++;console.log('PASS actual SVart sender queues offline, retries and prevents concurrent duplicates');

  const dev=await senderContext(new Map(),{dev:true});
  assert.equal(dev.window.svartCloud.sendEar(result),null);
  await dev.window.svartCloud.flush();
  assert.equal(dev.count(),0);
  passed++;console.log('PASS dev mode never contacts Firebase');

  console.log('SYSTEM QC: '+passed+' groups passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
