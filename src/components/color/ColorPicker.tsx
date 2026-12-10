'use client'

import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  clamp, formatInput, hsvToRgb, parseColor, parseFormatInput, rgbToHsv, toCssColor,
  type ColorFormat, type HSV,
} from '@/lib/color/convert'
import { ALL_SWATCHES, BASIC_SWATCHES, TRADITIONAL_GROUPS, type ColorSwatch } from '@/lib/color/traditional'

export interface ColorPickerProps {
  /** 受控色值：#rgb / #rrggbb / #rrggbbaa / rgb() / rgba() */
  value: string
  onChange: (color: string) => void
  ariaLabel?: string
  /** 触发方块尺寸（px），默认 34 */
  size?: number
  /** 弹出的色板是否含中国传统色，默认 true；false 时只显示基础色 */
  traditional?: boolean
  /** 输入区默认格式，默认 hex */
  defaultFormat?: ColorFormat
  className?: string
}

/**
 * 公共颜色选择器：点击色块弹出 VS Code 风格面板。
 * HSV 方块 + 色相条 + Hex/RGB/HSL 输入 + 不透明度 + 系统吸管 + 色板网格。
 * 色值统一以 CSS 字符串输出（不透明为 #rrggbb，半透明为 #rrggbbaa）。
 */
export function ColorPicker({
  value,
  onChange,
  ariaLabel = '颜色',
  size = 34,
  traditional = true,
  defaultFormat = 'hex',
  className = '',
}: ColorPickerProps) {
  const [open, setOpen] = useState(false)
  const [hsv, setHsv] = useState<HSV>(() => rgbToHsv(parseColor(value)))
  const [alpha, setAlpha] = useState(() => parseColor(value).a)
  const [format, setFormat] = useState<ColorFormat>(defaultFormat)
  const [draft, setDraft] = useState(() => formatInput(parseColor(value), defaultFormat))
  const [hexDraft, setHexDraft] = useState(() => formatInput(parseColor(value), 'hex'))
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const [hover, setHover] = useState<ColorSwatch | null>(null)
  const [eyedropper, setEyedropper] = useState(false)

  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const svRef = useRef<HTMLDivElement>(null)
  const hueRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<'sv' | 'hue' | null>(null)

  const rgba = useMemo(() => hsvToRgb(hsv, alpha), [hsv, alpha])
  const css = useMemo(() => toCssColor(rgba), [rgba])
  const hueColor = useMemo(() => toCssColor(hsvToRgb({ h: hsv.h, s: 100, v: 100 }, 1)), [hsv.h])
  const swatches = traditional ? ALL_SWATCHES : BASIC_SWATCHES

  // 外部 value 变化时同步内部 HSV/alpha（避免重入：值由自己发出时跳过）
  const lastEmitted = useRef<string>(value)
  useEffect(() => {
    if (value.toLowerCase() === lastEmitted.current.toLowerCase()) return
    const c = parseColor(value)
    const h = rgbToHsv(c)
    setHsv(h)
    setAlpha(c.a)
    setDraft(formatInput(c, format))
    setHexDraft(formatInput(c, 'hex'))
    lastEmitted.current = value
  }, [value, format])

  const emit = useCallback((nextHsv: HSV, nextAlpha: number) => {
    const next = toCssColor(hsvToRgb(nextHsv, nextAlpha))
    lastEmitted.current = next
    onChange(next)
  }, [onChange])

  const syncDraft = useCallback((c: ReturnType<typeof parseColor>, f: ColorFormat) => {
    setDraft(formatInput(c, f))
    setHexDraft(formatInput(c, 'hex'))
  }, [])

  const applyParsed = useCallback((c: ReturnType<typeof parseColor>) => {
    const h = rgbToHsv(c)
    setHsv(h)
    setAlpha(c.a)
    syncDraft(c, format)
    emit(h, c.a)
  }, [emit, format, syncDraft])

  // 检测 EyeDropper API
  useEffect(() => {
    type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> }
    setEyedropper('EyeDropper' in window && typeof (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper === 'function')
  }, [])

  // 弹层定位：贴着触发块，空间不足时翻到上方 / 左侧
  const place = useCallback(() => {
    const el = rootRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const panelW = 262
    const panelH = panelRef.current?.offsetHeight ?? 500
    const gap = 8, margin = 8
    let left = r.left
    if (left + panelW > window.innerWidth - margin) left = window.innerWidth - panelW - margin
    let top = r.bottom + gap
    if (top + panelH > window.innerHeight - margin) {
      const up = r.top - panelH - gap
      top = up >= margin ? up : Math.max(margin, window.innerHeight - panelH - margin)
    }
    setPos({ top: Math.max(margin, top), left: Math.max(margin, left) })
  }, [])

  useLayoutEffect(() => { if (open) place() }, [open, place])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (rootRef.current?.contains(t) || panelRef.current?.contains(t)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, place])

  // SV 方块拖动
  const updateSv = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = svRef.current?.getBoundingClientRect()
    if (!r) return
    const s = clamp(((e.clientX - r.left) / r.width) * 100, 0, 100)
    const v = clamp((1 - (e.clientY - r.top) / r.height) * 100, 0, 100)
    const next = { ...hsv, s, v }
    setHsv(next)
    syncDraft(hsvToRgb(next, alpha), format)
    emit(next, alpha)
  }
  // 色相条拖动
  const updateHue = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = hueRef.current?.getBoundingClientRect()
    if (!r) return
    const h = clamp(((e.clientX - r.left) / r.width) * 360, 0, 360)
    const next = { ...hsv, h }
    setHsv(next)
    syncDraft(hsvToRgb(next, alpha), format)
    emit(next, alpha)
  }
  const onPointerDown = (which: 'sv' | 'hue') => (e: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = which
    e.currentTarget.setPointerCapture(e.pointerId)
    if (which === 'sv') updateSv(e); else updateHue(e)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current === 'sv') updateSv(e)
    else if (dragRef.current === 'hue') updateHue(e)
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }

  const commitDraft = () => {
    const c = parseFormatInput(draft, format)
    if (c) applyParsed(c)
    else syncDraft(rgba, format)
  }

  const changeFormat = (f: ColorFormat) => {
    setFormat(f)
    setDraft(formatInput(rgba, f))
  }

  const pickScreen = async () => {
    type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> }
    const E = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper
    if (!E) return
    try {
      const res = await new E().open()
      applyParsed(parseColor(res.sRGBHex))
    } catch { /* 用户取消吸管 */ }
  }

  const groups = useMemo(() => {
    const base: ColorSwatch[] = BASIC_SWATCHES
    return traditional ? [base, ...TRADITIONAL_GROUPS.map((g) => g.colors)] : [base]
  }, [traditional])

  return (
    <div ref={rootRef} className={`relative inline-flex ${className}`}>
      <button
        type="button"
        aria-label={`${ariaLabel}，当前 ${css}`}
        aria-expanded={open}
        data-testid="color-trigger"
        onClick={() => setOpen((v) => !v)}
        className="shrink-0 rounded-md border border-line transition hover:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
        style={{ width: size, height: size, background: css }}
        title={css}
      />
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={`${ariaLabel}选择器`}
          data-testid="color-panel"
          className="fixed rounded-lg border border-line bg-panel2 p-2.5 shadow-2xl z-[100]"
          style={{ top: pos.top, left: pos.left, width: 262 }}
        >
          {/* 饱和度 / 明度方块 */}
          <div
            ref={svRef}
            data-testid="color-sv"
            onPointerDown={onPointerDown('sv')}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="relative h-[150px] w-full cursor-crosshair touch-none rounded-md border border-line"
            style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hueColor})` }}
          >
            <div
              className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.6)]"
              style={{ left: `${hsv.s}%`, top: `${100 - hsv.v}%`, background: css }}
            />
          </div>

          {/* 吸管 + 色相条 */}
          <div className="mt-2 flex items-center gap-2">
            {eyedropper ? (
              <button
                type="button"
                aria-label="屏幕吸管"
                data-testid="color-eyedropper"
                onClick={() => void pickScreen()}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-panel text-muted transition hover:text-fg hover:border-accent"
                title="屏幕取色"
              >
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M11.2 2.4a1.8 1.8 0 0 1 2.5 2.5l-1.5 1.5.9.9-1.3 1.3-.9-.9-5.2 5.2-2.5.6.6-2.5 5.2-5.2-.9-.9 1.3-1.3.9.9 1.9-2.1Z" />
                </svg>
              </button>
            ) : <span className="w-7 shrink-0" />}
            <div
              ref={hueRef}
              data-testid="color-hue"
              onPointerDown={onPointerDown('hue')}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className="relative h-3 flex-1 cursor-pointer touch-none rounded-full border border-line"
              style={{ background: 'linear-gradient(to right, #f00 0%, #ff0 16.7%, #0f0 33.3%, #0ff 50%, #00f 66.7%, #f0f 83.3%, #f00 100%)' }}
            >
              <div
                className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.6)]"
                style={{ left: `${(hsv.h / 360) * 100}%`, background: hueColor }}
              />
            </div>
          </div>

          {/* 格式 / 值 / 不透明度 */}
          <div className="mt-2 flex items-center gap-1.5">
            <select
              aria-label="颜色格式"
              data-testid="color-format"
              value={format}
              onChange={(e) => changeFormat(e.target.value as ColorFormat)}
              className="w-[62px] rounded-md border border-line bg-panel px-1 py-1 text-[11px] text-fg outline-none focus:border-accent"
            >
              <option value="hex">Hex</option>
              <option value="rgb">RGB</option>
              <option value="hsl">HSL</option>
            </select>
            <input
              aria-label="颜色值"
              data-testid="color-value"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitDraft}
              onKeyDown={(e) => { if (e.key === 'Enter') { commitDraft(); e.currentTarget.blur() } }}
              spellCheck={false}
              className="min-w-0 flex-1 rounded-md border border-line bg-panel px-2 py-1 font-mono text-[11px] text-fg outline-none focus:border-accent"
            />
            <div className="flex items-center gap-0.5 rounded-md border border-line bg-panel px-1.5 py-1">
              <input
                aria-label="不透明度"
                data-testid="color-alpha"
                type="number"
                min={0}
                max={100}
                value={Math.round(alpha * 100)}
                onChange={(e) => {
                  const a = clamp(Number(e.target.value) || 0, 0, 100) / 100
                  setAlpha(a)
                  syncDraft(hsvToRgb(hsv, a), format)
                  emit(hsv, a)
                }}
                className="w-8 bg-transparent text-right text-[11px] text-fg outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <span className="text-[11px] text-muted">%</span>
            </div>
          </div>

          <div className="my-2 border-t border-line" />

          {/* 色板：基础色 + 传统色分组 */}
          <div className="grid grid-cols-8 gap-1">
            {groups.flatMap((row, ri) => [
              ...row.map((c, ci) => (
                <button
                  key={`${ri}-${ci}-${c.value}`}
                  type="button"
                  title={`${c.name} ${c.value}`}
                  aria-label={`选择${c.name}`}
                  data-testid="color-swatch"
                  data-name={c.name}
                  onMouseEnter={() => setHover(c)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => applyParsed(parseColor(c.value))}
                  className={`aspect-square rounded-[3px] border transition hover:scale-110 ${css.toLowerCase() === c.value.toLowerCase() ? 'border-accent ring-1 ring-accent' : 'border-black/30'}`}
                  style={{ background: c.value }}
                />
              )),
            ])}
          </div>
          <p className="mt-1.5 truncate text-[10px] text-muted">
            {hover ? `${hover.name} · ${hover.value}` : traditional ? `${ALL_SWATCHES.length} 色 · 含中国传统色` : `${BASIC_SWATCHES.length} 色`}
          </p>
        </div>
      )}
    </div>
  )
}
