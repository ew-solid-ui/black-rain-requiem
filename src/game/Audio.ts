/** 全程序化合成的音效系统（WebAudio），无需任何外部音频资源 */
export class GameAudio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noise: AudioBuffer | null = null
  private rainGain: GainNode | null = null
  private rainStarted = false
  private volume = 0.6
  private muted = false

  get ready() {
    return this.ctx !== null
  }

  /** 在用户手势中调用，创建音频上下文 */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return this.ctx
    }
    try {
      const ctx = new AudioContext()
      const master = ctx.createGain()
      master.gain.value = this.muted ? 0 : this.volume
      master.connect(ctx.destination)
      this.ctx = ctx
      this.master = master
      // 2.5 秒白噪声缓冲
      const len = Math.floor(ctx.sampleRate * 2.5)
      const buf = ctx.createBuffer(1, len, ctx.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
      this.noise = buf
      if (ctx.state === 'suspended') void ctx.resume()
    } catch {
      // 音频不可用时静默降级
    }
    return this.ctx
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v / 100))
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03)
    }
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03)
    }
  }

  private noiseSource(ctx: AudioContext) {
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    return src
  }

  private env(gain: GainNode, t: number, peak: number, attack: number, decay: number) {
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.linearRampToValueAtTime(peak, t + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
  }

  startRain() {
    const ctx = this.ensure()
    if (!ctx || !this.master || this.rainStarted) return
    const src = this.noiseSource(ctx)
    src.loop = true
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 520
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 5200
    const gain = ctx.createGain()
    gain.gain.value = 0.12
    src.connect(hp).connect(lp).connect(gain).connect(this.master)
    src.start()
    this.rainStarted = true
    this.rainGain = gain
  }

  setRainLevel(level: number) {
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.4)
    }
  }

  playGunshot() {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    // 枪口爆裂噪声
    const n = this.noiseSource(ctx)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1500
    bp.Q.value = 0.55
    const ng = ctx.createGain()
    this.env(ng, t, 0.62, 0.004, 0.12)
    n.connect(bp).connect(ng).connect(this.master)
    n.start(t)
    n.stop(t + 0.2)
    // 低频冲击
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(170, t)
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11)
    const og = ctx.createGain()
    this.env(og, t, 0.55, 0.003, 0.13)
    osc.connect(og).connect(this.master)
    osc.start(t)
    osc.stop(t + 0.2)
    // 高频机械脆响
    const crack = ctx.createOscillator()
    crack.type = 'square'
    crack.frequency.setValueAtTime(1100, t)
    crack.frequency.exponentialRampToValueAtTime(260, t + 0.035)
    const cg = ctx.createGain()
    this.env(cg, t, 0.1, 0.002, 0.04)
    crack.connect(cg).connect(this.master)
    crack.start(t)
    crack.stop(t + 0.06)
  }

  playDryFire() {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.value = 1500
    const g = ctx.createGain()
    this.env(g, t, 0.14, 0.002, 0.03)
    osc.connect(g).connect(this.master)
    osc.start(t)
    osc.stop(t + 0.05)
  }

  playingReload(duration: number) {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    const click = (at: number, freq: number, gainPeak: number) => {
      const src = this.noiseSource(ctx)
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = freq
      bp.Q.value = 2.2
      const g = ctx.createGain()
      this.env(g, t + at, gainPeak, 0.004, 0.06)
      src.connect(bp).connect(g).connect(this.master!)
      src.start(t + at)
      src.stop(t + at + 0.12)
    }
    click(0.1, 2200, 0.28)
    click(0.62, 1500, 0.2)
    click(duration - 0.52, 2400, 0.3)
    click(duration - 0.18, 3000, 0.22)
  }

  playHit(headshot: boolean) {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    const n = this.noiseSource(ctx)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = headshot ? 900 : 600
    const g = ctx.createGain()
    this.env(g, t, 0.32, 0.003, 0.09)
    n.connect(lp).connect(g).connect(this.master)
    n.start(t)
    n.stop(t + 0.14)
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(headshot ? 240 : 140, t)
    osc.frequency.exponentialRampToValueAtTime(60, t + 0.09)
    const og = ctx.createGain()
    this.env(og, t, 0.24, 0.003, 0.1)
    osc.connect(og).connect(this.master)
    osc.start(t)
    osc.stop(t + 0.16)
    if (headshot) {
      const ping = ctx.createOscillator()
      ping.type = 'triangle'
      ping.frequency.setValueAtTime(1900, t)
      ping.frequency.exponentialRampToValueAtTime(2600, t + 0.06)
      const pg = ctx.createGain()
      this.env(pg, t, 0.11, 0.002, 0.07)
      ping.connect(pg).connect(this.master)
      ping.start(t)
      ping.stop(t + 0.1)
    }
  }

  playGrowl(intensity = 1) {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    const dur = 0.55 + Math.random() * 0.65
    const base = 62 + Math.random() * 46
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(base, t)
    osc.frequency.linearRampToValueAtTime(base * (0.72 + Math.random() * 0.3), t + dur)
    const lfo = ctx.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.value = 4 + Math.random() * 4
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = base * 0.14
    lfo.connect(lfoGain).connect(osc.frequency)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 420
    lp.Q.value = 2.4
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(0.12 * intensity, t + 0.12)
    g.gain.linearRampToValueAtTime(0.07 * intensity, t + dur * 0.7)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(lp).connect(g).connect(this.master)
    osc.start(t)
    lfo.start(t)
    osc.stop(t + dur + 0.05)
    lfo.stop(t + dur + 0.05)
  }

  playAttack() {
    this.playGrowl(1.6)
    const ctx = this.ctx
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    const n = this.noiseSource(ctx)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(700, t)
    bp.frequency.exponentialRampToValueAtTime(2400, t + 0.12)
    bp.Q.value = 1.2
    const g = ctx.createGain()
    this.env(g, t, 0.2, 0.01, 0.14)
    n.connect(bp).connect(g).connect(this.master)
    n.start(t)
    n.stop(t + 0.2)
  }

  playHurt() {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    const n = this.noiseSource(ctx)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 760
    const g = ctx.createGain()
    this.env(g, t, 0.42, 0.005, 0.22)
    n.connect(lp).connect(g).connect(this.master)
    n.start(t)
    n.stop(t + 0.32)
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(150, t)
    osc.frequency.exponentialRampToValueAtTime(62, t + 0.22)
    const og = ctx.createGain()
    this.env(og, t, 0.26, 0.01, 0.24)
    osc.connect(og).connect(this.master)
    osc.start(t)
    osc.stop(t + 0.32)
  }

  playShove() {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    const n = this.noiseSource(ctx)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(380, t)
    bp.frequency.exponentialRampToValueAtTime(2000, t + 0.2)
    bp.Q.value = 0.9
    const g = ctx.createGain()
    this.env(g, t, 0.28, 0.03, 0.22)
    n.connect(bp).connect(g).connect(this.master)
    n.start(t)
    n.stop(t + 0.34)
  }

  playPickup() {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    ;[660, 990].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = freq
      const g = ctx.createGain()
      this.env(g, t + i * 0.09, 0.15, 0.01, 0.16)
      osc.connect(g).connect(this.master!)
      osc.start(t + i * 0.09)
      osc.stop(t + i * 0.09 + 0.22)
    })
  }

  playHeal() {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    const master = this.master
    const rustle = (
      type: BiquadFilterType,
      from: number,
      to: number,
      volume: number,
      duration: number,
      delay: number,
    ) => {
      const start = t + delay
      const noise = this.noiseSource(ctx)
      const filter = ctx.createBiquadFilter()
      filter.type = type
      filter.frequency.setValueAtTime(from, start)
      filter.frequency.exponentialRampToValueAtTime(to, start + duration)
      const gain = ctx.createGain()
      this.env(gain, start, volume * 0.49, 0.003, duration)
      noise.connect(filter).connect(gain).connect(master)
      noise.start(start)
      noise.stop(start + duration + 0.025)
    }
    rustle('lowpass', 2340, 540, 0.173, 0.961, 0.08)
    rustle('bandpass', 5210, 1370, 0.29, 0.31, 0.116)
  }

  playHealComplete() {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    const duration = 0.353
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(316, t)
    osc.frequency.exponentialRampToValueAtTime(557, t + duration)
    const gain = ctx.createGain()
    this.env(gain, t, 0.103 * 0.49, 0.003, duration)
    osc.connect(gain).connect(this.master)
    osc.start(t)
    osc.stop(t + duration + 0.025)
  }

  playWaveStart() {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    for (const freq of [55, 82.5, 110]) {
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.value = freq
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 480
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(0.16, t + 0.25)
      g.gain.setValueAtTime(0.16, t + 0.7)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5)
      osc.connect(lp).connect(g).connect(this.master)
      osc.start(t)
      osc.stop(t + 1.6)
    }
  }

  playWaveClear() {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    ;[392, 523, 659].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.value = freq
      const g = ctx.createGain()
      this.env(g, t + i * 0.12, 0.12, 0.02, 0.4)
      osc.connect(g).connect(this.master!)
      osc.start(t + i * 0.12)
      osc.stop(t + i * 0.12 + 0.55)
    })
  }

  playThunder(delay: number) {
    if (!this.ctx || !this.master) return
    const ctx = this.ctx
    const t = ctx.currentTime + Math.max(0.05, delay)
    const n = this.noiseSource(ctx)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(320, t)
    lp.frequency.exponentialRampToValueAtTime(70, t + 1.6)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(0.5, t + 0.12)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4)
    n.connect(lp).connect(g).connect(this.master)
    n.start(t)
    n.stop(t + 2.8)
    const rumble = ctx.createOscillator()
    rumble.type = 'sine'
    rumble.frequency.setValueAtTime(48, t)
    rumble.frequency.exponentialRampToValueAtTime(28, t + 1.8)
    const rg = ctx.createGain()
    rg.gain.setValueAtTime(0.0001, t)
    rg.gain.linearRampToValueAtTime(0.3, t + 0.2)
    rg.gain.exponentialRampToValueAtTime(0.0001, t + 2.2)
    rumble.connect(rg).connect(this.master)
    rumble.start(t)
    rumble.stop(t + 2.4)
  }

  playClick() {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = 880
    const g = ctx.createGain()
    this.env(g, t, 0.1, 0.003, 0.05)
    osc.connect(g).connect(this.master)
    osc.start(t)
    osc.stop(t + 0.08)
  }

  dispose() {
    if (this.ctx) {
      void this.ctx.close()
      this.ctx = null
      this.master = null
      this.rainStarted = false
    }
  }
}
