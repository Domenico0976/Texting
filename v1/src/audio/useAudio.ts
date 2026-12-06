import { useEffect, useRef, useState } from 'react'
import { AudioEngine, type Levels } from './engine'

export type AudioState = {
  loaded: boolean
  playing: boolean
  time: number
  duration: number
  error: string | null
  levels: Levels
  name: string
}

const EMPTY: Levels = { level: 0, kick: 0, bass: 0 }

export function useAudioEngine() {
  const engine = useRef<AudioEngine | null>(null)
  if (!engine.current) engine.current = new AudioEngine()
  const [state, setState] = useState<AudioState>({
    loaded: false,
    playing: false,
    time: 0,
    duration: 0,
    error: null,
    levels: EMPTY,
    name: '',
  })

  useEffect(() => {
    let raf = 0
    let last = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (now - last < 33) return
      last = now
      const audio = engine.current!
      if (!audio.duration) return
      setState((prev) => ({
        ...prev,
        playing: audio.playing,
        time: audio.time,
        levels: audio.playing ? audio.levels() : EMPTY,
      }))
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  const load = async (file: File) => {
    try {
      await engine.current!.load(file)
      setState((prev) => ({
        ...prev,
        loaded: true,
        error: null,
        name: engine.current!.name,
        duration: engine.current!.duration,
        time: 0,
        playing: false,
        levels: EMPTY,
      }))
    } catch {
      setState((prev) => ({ ...prev, loaded: false, error: 'Could not decode this file', name: '' }))
    }
  }

  const toggle = async () => {
    const audio = engine.current!
    if (!audio.duration) return
    if (audio.playing) {
      audio.pause()
      setState((prev) => ({ ...prev, playing: false, time: audio.time, levels: EMPTY }))
    } else {
      await audio.play()
      setState((prev) => ({ ...prev, playing: true }))
    }
  }

  const stop = () => {
    engine.current!.stop()
    setState((prev) => ({ ...prev, playing: false, time: 0, levels: EMPTY }))
  }

  return { ...state, load, toggle, stop }
}
