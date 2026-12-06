/** One media element feeds both EQ chains so switching preserves the playhead. */
class EarComparison {
  constructor(media) {
    this.media = media;
    this.context = null;
    this.mix = 0; // 0 = 내 귀, 1 = 고른 달팽이의 귀 (11/22 슬라이더)
  }

  createChain(source, output) {
    const filters = ['lowshelf', 'peaking', 'highshelf'].map(type => {
      const filter = this.context.createBiquadFilter();
      filter.type = type;
      filter.Q.value = 1;
      return filter;
    });
    const level = this.context.createGain();
    const mix = this.context.createGain();
    mix.gain.value = 0;
    const nodes = [source, ...filters, level, mix, output];
    nodes.slice(0, -1).forEach((node, i) => node.connect(nodes[i + 1]));
    return { filters, level, mix };
  }

  configure(own, other, mix) {
    this.own = own;
    this.other = other;
    this.mix = Math.max(0, Math.min(1, mix));
    if (!this.context) return;
    this.setFilters(this.chains.own, own);
    this.setFilters(this.chains.other, other);
    const time = this.context.currentTime;
    // 같은 음원을 두 번 처리한 신호이므로 합이 1인 비율로 섞는다.
    // 동일한 귀를 비교할 때 중간 지점에서 음량이 커지는 것을 방지한다.
    const m = !this.own ? 1 : !this.other ? 0 : this.mix;
    const gains = { own: this.own ? 1 - m : 0, other: this.other ? m : 0 };
    for (const key of ['own', 'other']) this.chains[key].mix.gain.setTargetAtTime(gains[key], time, 0.015);
  }

  setFilters(chain, profile) {
    if (!profile) return;
    const settings = comparisonSettings(profile);
    const signature = settings.map(value => `${value.freq}/${value.db}`).join(':');
    if (chain.signature === signature) return;
    chain.signature = signature;
    chain.filters.forEach((filter, i) => {
      filter.frequency.value = settings[i].freq;
      filter.gain.value = settings[i].db;
    });
    // Log-spaced pink reference. Approximate level matching leaves the EQ shape audible.
    const ceiling = Math.min(20000, this.context.sampleRate * 0.49);
    const bands = Float32Array.from({ length: 48 }, (_, i) => 20 * (ceiling / 20) ** (i / 47));
    const mag = new Float32Array(bands.length), phase = new Float32Array(bands.length);
    const response = new Float32Array(bands.length).fill(1);
    for (const filter of chain.filters) {
      filter.getFrequencyResponse(bands, mag, phase);
      response.forEach((value, i) => { response[i] = value * mag[i]; });
    }
    const rms = Math.sqrt(response.reduce((sum, value) => sum + value ** 2, 0) / response.length);
    chain.level.gain.setTargetAtTime(Math.min(1.5, 1 / Math.max(0.1, rms)), this.context.currentTime, 0.02);
  }

  play() {
    if (!this.context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      this.context = new Context();
      this.context.addEventListener('statechange', () => {
        if (this.context.state === 'interrupted' && !this.media.paused) {
          window.dispatchEvent(new Event('hearinginterrupted'));
        }
      });
      const source = this.context.createMediaElementSource(this.media);
      // 12/06: 곡을 −18 LUFS로 다시 만들고(SVart scripts/prepare-tower-mobile-audio.py) 0.23배 낮추던 것을 없앰.
      // EQ로 올린 대역이 넘치지 않게 마지막에 피크 리미터를 둠 (Claude가 정함)
      const output = this.context.createGain();
      output.gain.value = 1;
      const limiter = this.context.createDynamicsCompressor();
      limiter.threshold.value = -2;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      output.connect(limiter);
      limiter.connect(this.context.destination);
      this.chains = { own: this.createChain(source, output), other: this.createChain(source, output) };
      this.configure(this.own, this.other, this.mix);
    }
    // iOS requires both calls to start within the tap event.
    return Promise.all([this.context.resume(), this.media.play()]);
  }
}
