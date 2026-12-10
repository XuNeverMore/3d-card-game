'use client'

import type { ReactNode } from 'react'
import {
  ANIM_KINDS, EASINGS, SLIDE_DIRECTIONS,
  type AnimConfig, type AnimPhase, type AnimSpec, type EasingName, type SlideDirection,
} from '@/lib/animation/types'
import { timelineStops } from '@/lib/animation/core'

export interface AnimationEditorProps {
  value: AnimConfig
  onChange: (next: AnimConfig) => void
  /** 当前时间轴位置（秒） */
  time: number
  total: number
  playing: boolean
  onToggle: () => void
  onSeek: (t: number) => void
  onRestart?: () => void
  /** 入场与出场之间的停留秒数，默认 1.4 */
  hold?: number
  ariaLabel?: string
  className?: string
}

/**
 * 公共动画配置面板：入场 / 出场各自设类型、方向、幅度、执行时间与缓动，
 * 底部时间轴可播放、拖动预览。组件只输出配置与时间轴事件，不渲染目标元素。
 */
export function AnimationEditor({
  value,
  onChange,
  time,
  total,
  playing,
  onToggle,
  onSeek,
  onRestart,
  hold = 1.4,
  ariaLabel = '动画',
  className = '',
}: AnimationEditorProps) {
  const patchPhase = (phase: AnimPhase, patch: Partial<AnimSpec>) => {
    onChange({ ...value, [phase]: { ...value[phase], ...patch } })
  }

  const stops = timelineStops(value, hold)
  const progress = total > 0 ? (time / total) * 100 : 0

  return (
    <div className={`flex flex-col gap-3 ${className}`} aria-label={ariaLabel}>
      <PhaseBlock
        phase="enter"
        title="入场动画"
        spec={value.enter}
        onChange={(patch) => patchPhase('enter', patch)}
      />
      <PhaseBlock
        phase="exit"
        title="出场动画"
        spec={value.exit}
        onChange={(patch) => patchPhase('exit', patch)}
      />

      {/* 时间轴 */}
      <div className="rounded-lg border border-line bg-panel2/50 p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-muted">时间轴预览</span>
          <span className="font-mono text-[10px] text-muted tabular-nums">
            {time.toFixed(2)}s / {total.toFixed(2)}s
          </span>
        </div>

        <div
          className="relative h-[22px] cursor-pointer rounded-md border border-line bg-ink/60 overflow-hidden"
          data-testid="anim-timeline"
          aria-label="动画时间轴"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            onSeek(((e.clientX - r.left) / r.width) * total)
          }}
        >
          <div className="absolute inset-y-0 left-0 bg-accent/25" style={{ width: stops.enterEnd }} title="入场" />
          <div className="absolute inset-y-0 bg-panel3/70" style={{ left: stops.enterEnd, width: `calc(${stops.exitStart} - ${stops.enterEnd})` }} title="停留" />
          <div className="absolute inset-y-0 right-0 bg-mint/20" style={{ left: stops.exitStart }} title="出场" />
          <div className="absolute inset-y-0 w-[2px] bg-fg shadow-[0_0_6px_rgba(233,235,245,.8)]" style={{ left: `${progress}%` }} />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggle}
            aria-label={playing ? '暂停动画' : '播放动画'}
            data-testid="anim-play"
            className="rounded-md border border-accent/40 bg-accent/15 px-2.5 py-1 text-[11px] text-accent transition hover:bg-accent/25"
          >{playing ? '❚❚ 暂停' : '▶ 播放'}</button>
          {onRestart && (
            <button
              type="button"
              onClick={onRestart}
              className="rounded-md border border-line bg-panel2 px-2.5 py-1 text-[11px] text-muted transition hover:text-fg hover:border-accent"
            >重播</button>
          )}
          <span className="text-[10px] text-muted/80 ml-auto">点击时间轴可跳转</span>
        </div>
      </div>
    </div>
  )
}

function PhaseBlock({
  phase, title, spec, onChange,
}: {
  phase: AnimPhase
  title: string
  spec: AnimSpec
  onChange: (patch: Partial<AnimSpec>) => void
}) {
  const selectClass = 'rounded-md border border-line bg-panel2 px-2 py-1.5 text-[11px] text-fg outline-none focus:border-accent'
  const labelClass = 'text-[10px] text-muted'

  const kindMeta = ANIM_KINDS.find((k) => k.id === spec.kind)
  const hint = spec.kind === 'none' ? '关闭' : `${spec.duration.toFixed(2)}s · ${spec.easing}`

  return (
    <div className="rounded-lg border border-line bg-panel2/40 p-3 flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] text-fg">{title}</span>
        <span className="text-[10px] text-muted/70">{hint}</span>
      </div>

      <div className="flex items-center gap-2">
        <span className={`w-9 shrink-0 ${labelClass}`}>类型</span>
        <select
          aria-label={`${title}类型`}
          data-testid={`anim-${phase}-kind`}
          value={spec.kind}
          onChange={(e) => onChange({ kind: e.target.value as AnimSpec['kind'] })}
          className={`${selectClass} flex-1`}
          title={kindMeta?.hint}
        >
          {ANIM_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
      </div>

      {spec.kind !== 'none' && (
        <>
          {spec.kind === 'slide' && (
            <>
              <div className="flex items-center gap-2">
                <span className={`w-9 shrink-0 ${labelClass}`}>方向</span>
                <div className="flex flex-1 overflow-hidden rounded-md border border-line">
                  {SLIDE_DIRECTIONS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      aria-label={`${title}方向${d.label}`}
                      data-testid={`anim-${phase}-dir-${d.id}`}
                      onClick={() => onChange({ direction: d.id as SlideDirection })}
                      className={`flex-1 py-1 text-[11px] transition ${spec.direction === d.id ? 'bg-accent/20 text-fg' : 'text-muted hover:bg-panel2'}`}
                    >{d.label}</button>
                  ))}
                </div>
              </div>
              <SliderLine
                label="距离"
                aria={`${title}距离`}
                value={spec.distance}
                min={0.1}
                max={2}
                step={0.1}
                suffix="×"
                onChange={(distance) => onChange({ distance })}
              />
            </>
          )}

          {spec.kind === 'zoom' && (
            <SliderLine
              label="缩放"
              aria={`${title}缩放`}
              value={spec.scale}
              min={0.1}
              max={2}
              step={0.05}
              suffix="×"
              onChange={(scale) => onChange({ scale })}
            />
          )}

          <SliderLine
            label="时长"
            aria={`${title}时长`}
            value={spec.duration}
            min={0.1}
            max={4}
            step={0.1}
            suffix="s"
            onChange={(duration) => onChange({ duration })}
          />

          <div className="flex items-center gap-2">
            <span className={`w-9 shrink-0 ${labelClass}`}>缓动</span>
            <select
              aria-label={`${title}缓动`}
              value={spec.easing}
              onChange={(e) => onChange({ easing: e.target.value as EasingName })}
              className={`${selectClass} flex-1`}
            >
              {EASINGS.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </div>
        </>
      )}
    </div>
  )
}

function SliderLine({
  label, aria, value, min, max, step, suffix, onChange,
}: {
  label: string
  aria: string
  value: number
  min: number
  max: number
  step: number
  suffix: string
  onChange: (v: number) => void
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-9 shrink-0 text-[10px] text-muted">{label}</span>
      <input
        type="range"
        aria-label={aria}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="flex-1"
      />
      <span className="w-11 text-right font-mono text-[10px] text-muted tabular-nums">{value.toFixed(2)}{suffix}</span>
    </div>
  )
}

/** 供使用方在配置区上方放置标题/说明的插槽占位（保持组件 API 稳定）。 */
export function AnimationSection({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] text-muted">{title}</span>
        {hint && <span className="text-[10px] text-muted/70 truncate">{hint}</span>}
      </div>
      {children}
    </div>
  )
}
