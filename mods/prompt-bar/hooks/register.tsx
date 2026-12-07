import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionUsage } from 'claude-code'

import type { Meter } from '../types'

const EMPTY: Meter = { context: null, fiveHour: null, sevenDay: null, cacheExpiresAt: null }

const meter = atom({ plugin: 'prompt-bar', key: 'meter' } as const, EMPTY)
const nowAtom = atom({ plugin: 'prompt-bar', key: 'now' } as const, 0)
const isRewriting = atom({ plugin: 'prompt-bar', key: 'isRewriting' } as const, false)

const SYSTEM = `You are a prompt engineer. The user gives you a rough draft of a prompt they are about to send to Claude Code, an agentic coding assistant working in their repository.
Rewrite it into a stronger, more ambitious prompt:
- state the goal and the desired end result clearly
- add concrete requirements, edge cases and quality bars the draft implies
- ask for verification (tests, running it, checking the result) where it fits
- keep every fact, name, path and constraint from the draft; invent no facts
- keep the draft's language (German stays German, English stays English)
Answer with the rewritten prompt only: no preamble, no quotes, no commentary.`

/** Reduces Claude Code's own usage figures to what the bar draws. */
export function toMeter(u: Pick<SessionUsage, 'context' | 'rateLimits' | 'promptCache'>): Meter {
  const limit = (kind: string) => u.rateLimits.find(r => r.kind === kind)?.percentUsed ?? null
  const cache = u.promptCache

  return {
    context: u.context.percent ?? null,
    fiveHour: limit('five_hour'),
    sevenDay: limit('seven_day'),
    cacheExpiresAt: cache?.isWarm && cache.expiresAt !== undefined ? cache.expiresAt : null,
  }
}

/** Whole minutes left on the cache, rounded up; 0 means cold. */
export function minutesLeft(expiresAt: number | null, now: number): number {
  if (expiresAt === null || expiresAt <= now) return 0
  return Math.ceil((expiresAt - now) / 60_000)
}

function tone(pct: number | null): string {
  if (pct === null) return '#888888'
  if (pct >= 85) return '#e5534b'
  if (pct >= 60) return '#d4a72c'
  return '#3fb950'
}

/** A quarter-step ring glyph for the terminal, which draws no Svg. */
export function glyph(pct: number | null): string {
  if (pct === null) return '○'
  const steps = ['○', '◔', '◑', '◕', '●']
  return steps[Math.min(4, Math.round((Math.max(0, pct) / 100) * 4))]!
}

function ringSvg(pct: number | null): string {
  const r = 9
  const c = 2 * Math.PI * r
  const filled = pct === null ? 0 : (Math.min(100, Math.max(0, pct)) / 100) * c
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22">` +
    `<circle cx="11" cy="11" r="${r}" fill="none" stroke="#8884" stroke-width="3"/>` +
    `<circle cx="11" cy="11" r="${r}" fill="none" stroke="${tone(pct)}" stroke-width="3" ` +
    `stroke-linecap="round" stroke-dasharray="${filled.toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 11 11)"/>` +
    `</svg>`
  )
}

const fmt = (pct: number | null) => (pct === null ? '–' : `${Math.round(pct)}%`)

async function refresh($: EngineInterface): Promise<void> {
  const usage = await $.session.usage()
  const t = await $.clock.now()
  await update($, meter, () => toMeter(usage))
  await update($, nowAtom, () => t)
}

async function masterPrompt($: EngineInterface): Promise<void> {
  if (await read($, isRewriting)) return

  const draft = (await $.prompt.read()).text.trim()
  if (draft === '') {
    $.ui.toast('Master prompt: type a draft in the prompt box first')
    return
  }

  await update($, isRewriting, () => true)
  try {
    let model = 'sonnet'
    try {
      model = await $.session.model()
    } catch {
      // keep the alias
    }

    const r = await $.model.complete({
      model,
      system: SYSTEM,
      prompt: draft,
      maxTokens: 4096,
      timeoutMs: 120_000,
    })
    if (!r.isAnswered) {
      $.ui.toast(`Master prompt failed: ${r.reason}`)
      return
    }

    const current = (await $.prompt.read()).text.trim()
    if (current !== draft) {
      $.ui.toast('Master prompt: the draft changed meanwhile, left it alone')
      return
    }

    const text = r.text.trim()
    await $.prompt.fill({ text, mode: 'replace', cursor: text.length })
  } finally {
    await update($, isRewriting, () => false)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    // Only redraws the minutes left; reads nothing from the API.
    $.clock.every(30_000, () => {
      void $.clock.now().then(t => update($, nowAtom, () => t))
    })
    return result
  })

  on('session.measure', async ($, e, next) => {
    const t = await $.clock.now()
    await update($, meter, () => toMeter(e))
    await update($, nowAtom, () => t)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const m = await read($, meter)
    const now = await read($, nowAtom)
    const busy = await read($, isRewriting)
    const mins = minutesLeft(m.cacheExpiresAt, now)
    const cacheText = mins > 0 ? `cache warm · ${mins} min` : 'cache cold'
    const cacheColor = mins > 0 ? (mins <= 5 ? '#d4a72c' : '#3fb950') : '#888888'

    const rings: Array<[string, number | null]> = [
      ['ctx', m.context],
      ['5h', m.fiveHour],
      ['7d', m.sevenDay],
    ]

    const button = {
      key: 'master-prompt',
      label: busy ? 'Rewriting…' : '✦ Master prompt',
      variant: 'primary' as const,
      onPress: () => masterPrompt($),
    }

    if (e.surface === 'terminal') {
      const { Box, Text, Button } = $.ui.resolve(e)
      return (
        <Box flexDirection="row" gap={2}>
          {rings.map(([label, pct]) => (
            <Text color={tone(pct)}>
              {glyph(pct)} {label} {fmt(pct)}
            </Text>
          ))}
          <Text color={cacheColor}>{mins > 0 ? '●' : '○'} {cacheText}</Text>
          <Button {...button} />
        </Box>
      )
    }

    const { Box, Text, Button, Svg } = $.ui.resolve(e)
    return (
      <Box flexDirection="row" gap={2} alignItems="center">
        {rings.map(([label, pct]) => (
          <Box flexDirection="row" gap={1} alignItems="center">
            <Svg source={ringSvg(pct)} alt={`${label} ${fmt(pct)} used`} width={22} height={22} />
            <Text>
              {label} {fmt(pct)}
            </Text>
          </Box>
        ))}
        <Text color={cacheColor}>{mins > 0 ? '●' : '○'} {cacheText}</Text>
        <Button {...button} />
      </Box>
    )
  })
}
