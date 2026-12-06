// DEPRECATED — toy engine. The V0 engine (`../canvas/lib/audio` AudioEngine)
// is the source of truth, bound via `src/audio/v0audio.ts`. Kept so old
// imports fail loudly instead of silently; do not use for new code.
export type Levels = { level: number; kick: number; bass: number }

export class AudioEngine {
  private ctx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private buffer: AudioBuffer | null = null
  private source: AudioBufferSourceNode | null = null
  private startedAt = 0
  private offset = 0
  playing = false
  name = ''
  private prevBass = 0

  private ensure() {
    if (!this.ctx) this.ctx = new AudioContext()
    return this.ctx
  }

  async load(file: File) {
    const ctx = this.ensure()
    const data = await file.arrayBuffer()
    this.buffer = await ctx.decodeAudioData(data)
    this.name = file.name
    this.offset = 0
    this.playing = false
  }

  get duration() {
    return this.buffer?.duration ?? 0
  }

  get time() {
    if (!this.ctx || !this.playing) return this.offset
    return Math.min(this.duration, this.offset + (this.ctx.currentTime - this.startedAt))
  }

  async play() {
    if (!this.buffer || this.playing) return
    const ctx = this.ensure()
    await ctx.resume()
    const source = ctx.createBufferSource()
    source.buffer = this.buffer
    const gain = ctx.createGain()
    gain.gain.value = 0.9
    const analyser = this.analyser ?? (this.analyser = ctx.createAnalyser())
    analyser.fftSize = 512
    analyser.smoothingTimeConstant = 0.75
    source.connect(gain)
    gain.connect(analyser)
    analyser.connect(ctx.destination)
    source.onended = () => {
      if (this.playing) {
        this.playing = false
        this.offset = 0
      }
    }
    source.start(0, this.offset % Math.max(this.duration, 0.01))
    this.source = source
    this.startedAt = ctx.currentTime
    this.playing = true
  }

  pause() {
    if (!this.playing) return
    this.offset = this.time % Math.max(this.duration, 0.01)
    try {
      this.source?.stop()
    } catch {
      /* already stopped */
    }
    this.source = null
    this.playing = false
  }

  stop() {
    try {
      this.source?.stop()
    } catch {
      /* already stopped */
    }
    this.source = null
    this.offset = 0
    this.playing = false
  }

  levels(): Levels {
    if (!this.analyser) return { level: 0, kick: 0, bass: 0 }
    const bins = new Uint8Array(this.analyser.frequencyBinCount)
    this.analyser.getByteFrequencyData(bins)
    let sum = 0
    for (let i = 0; i < bins.length; i += 1) sum += bins[i]
    const level = sum / bins.length / 255
    let bassSum = 0
    const bassEnd = Math.min(10, bins.length)
    for (let i = 1; i < bassEnd; i += 1) bassSum += bins[i]
    const bass = bassSum / Math.max(1, bassEnd - 1) / 255
    const kick = Math.max(0, bass - this.prevBass) * 6
    this.prevBass = bass
    return { level: Math.min(1, level * 1.8), kick: Math.min(1, kick), bass: Math.min(1, bass * 1.4) }
  }
}
