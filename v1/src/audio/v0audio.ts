// v0audio.ts — V1 audio layer. The V0 engine in `../canvas/lib/audio` is the
// single source of truth: analysis, peaks, BPM, onsets, bands. Nothing here
// re-implements detection. This file only owns the React binding (load state,
// transport, a slow state tick). The waveform playhead reads the engine
// directly via ref so it stays smooth without re-rendering the dock.
import { useEffect, useRef, useState } from 'react'
import { AudioEngine } from '../canvas/lib/audio'

export type AudioStatus = 'idle' | 'loading' | 'ready' | 'error'

export type V0Audio = {
  engine: AudioEngine
  status: AudioStatus
  playing: boolean
  time: number
  duration: number
  bpm: number | null
  manualBpm: number | null
  level: number
  name: string
  error: string | null
  peaksVersion: number
  load: (file: File) => Promise<void>
  toggle: () => void
  stop: () => void
  seek: (seconds: number) => void
  setManualBpm: (bpm: number | null) => void
}

export function useV0Audio(): V0Audio {
  const engineRef = useRef<AudioEngine | null>(null)
  if (!engineRef.current) engineRef.current = new AudioEngine()
  const [status, setStatus] = useState<AudioStatus>('idle')
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [bpm, setBpm] = useState<number | null>(null)
  const [manualBpm, setManualBpmState] = useState<number | null>(null)
  const [level, setLevel] = useState(0)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [peaksVersion, setPeaksVersion] = useState(0)

  useEffect(() => {
    let raf = 0
    let last = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (now - last < 100) return
      last = now
      const engine = engineRef.current!
      engine.update(now)
      setPlaying(engine.isPlaying)
      setTime(engine.currentTime)
      setDuration(engine.duration)
      setBpm(engine.bpm)
      setLevel(engine.snapshot.level)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  const load = async (file: File) => {
    const engine = engineRef.current!
    setStatus('loading')
    setError(null)
    try {
      await engine.loadFile(file)
      setName(engine.snapshot.name)
      setDuration(engine.duration)
      setTime(0)
      setPlaying(false)
      setManualBpmState(null)
      setPeaksVersion((v) => v + 1)
      setStatus('ready')
    } catch {
      setError('Could not decode this file')
      setName('')
      setStatus('error')
    }
  }

  const toggle = () => {
    const engine = engineRef.current!
    if (engine.sourceKind === 'none') return
    if (engine.isPlaying) engine.pause()
    else engine.play()
    setPlaying(engine.isPlaying)
  }

  const stop = () => {
    const engine = engineRef.current!
    engine.pause()
    engine.seek(0)
    setPlaying(false)
    setTime(0)
  }

  const seek = (seconds: number) => {
    const engine = engineRef.current!
    if (engine.sourceKind === 'none') return
    engine.seek(seconds)
    setTime(engine.currentTime)
  }

  const setManualBpm = (bpm: number | null) => {
    engineRef.current!.setManualBpm(bpm)
    setManualBpmState(bpm)
    setBpm(engineRef.current!.bpm)
  }

  return { engine: engineRef.current, status, playing, time, duration, bpm, manualBpm, level, name, error, peaksVersion, load, toggle, stop, seek, setManualBpm }
}
