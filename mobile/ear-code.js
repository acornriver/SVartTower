/** SVart dev earCode.js의 v2 코드와 음역 EQ 값. */
const EAR_REGISTER = {
  O: { id: 'LOW', freq: 100 }, A: { id: 'MID', freq: 400 }, I: { id: 'HIGH', freq: 2500 },
};

function parseMobileCode(raw) {
  const input = String(raw).trim().toUpperCase().replace(/\s+/g, '');
  const code = input.replace(/K(?=\/)/g, 'k');
  const match = /^([OAI])([TEW])([VES])-?([LCR·])([LR·])([FBH·])(?:\((\d{1,2}(?:\.\d)?|–)k\/([0-9])\))?$/.exec(code);
  if (!match) return null;
  const [, register, low, high, center, ear, pitch, frequency, volume] = match;
  const hz = Number(frequency) * 1000;
  if (frequency && frequency !== '–' && (hz < 8000 || hz > 20000)) return null;
  const maxFreqHz = Number.isFinite(hz) ? hz : null;
  const letters = `${register}${low}${high}-${center}${ear}${pitch}`;
  return {
    code: volume === undefined ? letters : `${letters}(${frequency}k/${volume})`,
    v: 2,
    profile: {
      register: EAR_REGISTER[register].id,
      lowDb: ('TEW'.indexOf(low) - 1) * 8,
      highDb: ('VES'.indexOf(high) - 1) * 8,
      centerDeg: ({ L: -30, C: 0, R: 30 })[center] ?? null,
      dominantEar: ({ L: 'LEFT', R: 'RIGHT' })[ear] ?? null,
      pitchMode: pitch === '·' ? null : pitch,
      maxFreqHz,
      twistAmount: maxFreqHz === null ? null : (maxFreqHz - 8000) / 12000,
      volDb: volume === undefined ? null : -40 * (1 - Number(volume) / 9),
    },
  };
}

// SVart 감상 '내 귀'와 같이 개인 EQ를 1.5배로 (② ③ 최대 ±15 dB, ④ +4.5 dB. 12/07 (3차) 작가 요청, 사용자 선택)
const COMPARISON_EQ_SCALE = 1.5;
function comparisonSettings(profile) {
  const register = Object.values(EAR_REGISTER).find(value => value.id === profile.register);
  const k = COMPARISON_EQ_SCALE;
  return [
    { type: 'lowshelf', freq: 200, db: profileNumber(profile.lowDb, -10, 10, 0) * k },
    { type: 'peaking', freq: register?.freq ?? 400, db: register ? 3 * k : 0 },
    { type: 'highshelf', freq: 4000, db: profileNumber(profile.highDb, -10, 10, 0) * k },
  ];
}
