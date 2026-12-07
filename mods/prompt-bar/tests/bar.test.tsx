import { expect, test } from 'claude-code/testing'
import type { ModelUsage } from 'claude-code'

import { glyph, minutesLeft, toMeter } from '../hooks/register'

const BAR = {
  plugin: 'prompt-bar',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const NOW = 1_000_000
const USAGE = {
  startedAt: 0,
  context: { tokens: 42_000, window: 200_000, percent: 21 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 37.5 },
    { kind: 'seven_day', percentUsed: 88 },
  ],
  promptCache: { isWarm: true, expiresAt: NOW + 42 * 60_000, ttl: '1h' as const },
}

test('helpers', () => {
  expect(toMeter(USAGE)).toEqual({ context: 21, fiveHour: 37.5, sevenDay: 88, cacheExpiresAt: NOW + 42 * 60_000 })
  expect(toMeter({ context: { window: 1 }, rateLimits: [] })).toEqual({ context: null, fiveHour: null, sevenDay: null, cacheExpiresAt: null })
  expect(minutesLeft(NOW + 59 * 60_000 + 1, NOW)).toBe(60)
  expect(minutesLeft(NOW - 1, NOW)).toBe(0)
  expect(minutesLeft(null, NOW)).toBe(0)
  expect(glyph(0)).toBe('○')
  expect(glyph(50)).toBe('◑')
  expect(glyph(100)).toBe('●')
})

test('the bar shows rings and a warm cache on terminal and desktop', async ($, on) => {
  on('session.usage', () => ({ value: USAGE }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAR, surface })
    expect((await ui.find({ type: 'Text', text: /ctx/ }))?.text).toContain('21%')
    expect((await ui.find({ type: 'Text', text: /5h/ }))?.text).toContain('38%')
    expect((await ui.find({ type: 'Text', text: /7d/ }))?.text).toContain('88%')
    expect((await ui.find({ type: 'Text', text: /cache/ }))?.text).toContain('cache warm · 42 min')
    expect(await ui.find({ type: 'Button', key: 'master-prompt' })).toBeDefined()
    await ui.unmount()
  }
})

test('the bar says cold once the cache expired', async ($, on) => {
  on('session.usage', () => ({ value: { ...USAGE, promptCache: { isWarm: false, ttl: '1h' } } }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAR, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /cache/ }))?.text).toContain('cache cold')
  await ui.unmount()
})

test('Master prompt rewrites the draft and puts it back', async ($, on) => {
  const calls: unknown[] = []
  const filled: string[] = []
  on('prompt.read', () => ({ value: { text: 'fix the login bug', cursor: 17 } }))
  on('session.model', () => ({ value: 'opus' }))
  on('model.complete', (_, e) => {
    calls.push(e)
    return { value: { isAnswered: true, text: '  Find and fix the login bug, add a regression test.  ', usage: {} as ModelUsage } }
  })
  on('prompt.fill', (_, e) => {
    filled.push(e.text)
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })

  const ui = await $.ui.mount({ ...BAR, surface: 'terminal' })
  expect(calls.length).toBe(0)
  await ui.press({ key: 'master-prompt' })
  expect(calls.length).toBe(1)
  expect(filled).toEqual(['Find and fix the login bug, add a regression test.'])
  await ui.unmount()
})

test('Master prompt with an empty box calls no model', async ($, on) => {
  let called = false
  on('prompt.read', () => ({ value: { text: '   ', cursor: 0 } }))
  on('model.complete', () => {
    called = true
    return { value: { isAnswered: true, text: 'x', usage: {} as ModelUsage } }
  })
  on('ui.toast', () => ({ value: undefined }))

  const ui = await $.ui.mount({ ...BAR, surface: 'desktop' })
  await ui.press({ key: 'master-prompt' })
  expect(called).toBe(false)
  await ui.unmount()
})
