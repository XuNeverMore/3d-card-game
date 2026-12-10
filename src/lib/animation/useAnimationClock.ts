'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { timelineLength } from './core'
import type { AnimConfig } from './types'

/**
 * 时间轴时钟：播放/暂停/拖动，按动画总时长循环。
 * initialTime 默认 0；使用方通常传入场时长，让元素默认停在静止段（可见），点「重播」再看完整动画。
 */
export function useAnimationClock(anim: AnimConfig, hold = 1.4, initialTime = 0) {
  const total = timelineLength(anim, hold)
  const [time, setTime] = useState(initialTime)
  const [playing, setPlaying] = useState(false)
  const timeRef = useRef(initialTime)
  const rafRef = useRef<number | null>(null)
  const lastRef = useRef<number>(0)

  const seek = useCallback((t: number) => {
    const v = Math.min(total, Math.max(0, t))
    timeRef.current = v
    setTime(v)
  }, [total])

  useEffect(() => {
    if (!playing) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      rafRef.current = null
      return
    }
    lastRef.current = performance.now()
    const tick = (now: number) => {
      const dt = (now - lastRef.current) / 1000
      lastRef.current = now
      const next = timeRef.current + dt
      if (next >= total) {
        timeRef.current = 0
        setTime(0)
      } else {
        timeRef.current = next
        setTime(next)
      }
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [playing, total])

  useEffect(() => {
    if (timeRef.current > total) seek(total)
  }, [total, seek])

  const toggle = useCallback(() => setPlaying((v) => !v), [])
  const restart = useCallback(() => { seek(0); setPlaying(true) }, [seek])

  return { time, total, playing, seek, toggle, setPlaying, restart }
}
