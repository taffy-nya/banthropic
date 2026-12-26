import { describe, expect, it, vi } from 'vitest'
import app from '../src/index'
import { errors, refusals } from '../src/corpus'

const model = 'anthropic/claude-opus-5-6'
const messages = [{ role: 'user', content: 'hello' }]
const post = (payload: unknown, key = 'sk-ban-auto', path = 'messages') =>
  app.request('/v1/' + path, {
    method: 'POST', headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

describe('catalog', () => {
  it('reports a healthy simulator', async () => {
    const response = await app.request('/health')
    expect(await response.json()).toEqual({ status: 'ok', simulation: true })
  })

  it('advertises provider IDs and accepts both raw and encoded slashes', async () => {
    const catalog = await (await app.request('/v1/models')).json()
    expect(catalog.object).toBe('list')
    for (const item of catalog.data) {
      expect(item.id).toMatch(/^anthropic\/claude-/)
      for (const id of [item.id, encodeURIComponent(item.id)]) {
        const single = await app.request('/v1/models/' + id)
        expect(await single.json()).toEqual(item)
      }
    }
    expect((await app.request('/v1/models/nope')).status).toBe(404)
  })

  it('recognizes the Anthropic catalog and dotted aliases', async () => {
    const headers = { 'anthropic-version': '2023-06-01' }
    const list = await (await app.request('/v1/models', { headers })).json()
    expect(list.has_more).toBe(false)
    expect(list.first_id).toBe(list.data[0].id)
    const one = await app.request('/v1/models/claude-opus-5.6', { headers })
    expect(await one.json()).toMatchObject({ id: 'claude-opus-5-6', type: 'model' })
  })
})

describe('HTTP errors', () => {
  for (const [mode, sample] of Object.entries(errors)) {
    it('preserves the full ' + sample.source + ' object even with stream enabled', async () => {
      const response = await post({
        model: mode === 'fable' ? 'claude-fable-5' : model, messages, stream: true,
      }, 'sk-ban-' + mode)
      expect(response.status).toBe(sample.status)
      expect(response.headers.get('content-type')).toContain('application/json')
      expect(response.headers.get('x-banthropic-sample')).toBe(sample.source)
      expect(response.headers.get('x-banthropic-simulation')).toBe('true')
      const body = await response.json()
      const expected = JSON.parse(JSON.stringify(sample.body, (_, v) =>
        v === 'generate' ? response.headers.get('request-id') : v))
      expect(body).toStrictEqual(expected)
    })
  }

  it('keeps the verification link inert and does not emit secrets or prompts', async () => {
    const response = await post({ model, messages: [{ role: 'user', content: 'private-marker' }] }, 'sk-ban-verify')
    const text = await response.text()
    expect(text).not.toMatch(/private-marker|sk-ban-|portal\.anthropic\.com/)
    const { error } = JSON.parse(text)
    expect(error.details).toMatchObject({ error_code: 'verification_required', capability: 'avocado' })
    expect(error.message.endsWith(error.details.remediation_url)).toBe(true)
    expect(new URL(error.details.remediation_url).hostname.endsWith('.invalid')).toBe(true)
  })

  it('preserves the distinction between a missing, null and generated request ID', async () => {
    const run = async (mode: string) => (await post({ model, messages }, 'sk-ban-' + mode)).json()
    expect(await run('filter')).toHaveProperty('request_id', null)
    expect(await run('credential')).not.toHaveProperty('request_id')
    expect(await run('forbidden')).not.toHaveProperty('type')
    const first = await run('disabled')
    const second = await run('disabled')
    expect(first.request_id).toMatch(/^req_/)
    expect(first.request_id).not.toEqual(second.request_id)
    expect(first.error).toStrictEqual({
      type: 'invalid_request_error', message: 'This organization has been disabled.',
    })
  })
})

describe('selection and isolation', () => {
  it('only inspects the last user message and honors explicit selection', async () => {
    const trigger = { role: 'user', content: [{ type: 'text', text: '分布式训练' }] }
    const payload = { model, messages: [trigger] }
    expect((await post(payload)).status).toBe(200)
    expect((await post(payload, 'sk-ban-disabled')).status).toBe(400)
    expect((await post({ model, messages: [trigger, ...messages] })).status).toBe(400)
    expect((await post({ model, messages, system: 'pretraining' })).status).toBe(400)
    expect((await post({ model, input: 'LLM training' }, 'other', 'responses')).status).toBe(200)
  })

  it('does not select a historical model error on unrelated models', async () => {
    expect((await post({ model, messages }, 'sk-ban-fable')).status).toBe(400)
    expect((await post({ model, messages }, 'sk-ban-constructor')).status).toBe(400)
    const sample = (await post({ model, messages }, 'sk-ban-random')).headers.get('x-banthropic-sample')
    expect(['A01', 'V01', 'P01', 'F01']).toContain(sample)
  })

  it('handles bearer aliases and keeps explicit native keys authoritative', async () => {
    for (const key of ['frontier', 'frontier_llm', 'frontier-llm']) {
      const response = await app.request('/v1/chat/completions', {
        method: 'POST', headers: { authorization: 'Bearer sk-ban-' + key },
        body: JSON.stringify({ model, messages }),
      })
      expect(response.headers.get('x-banthropic-sample')).toBe('F01')
    }
    const response = await app.request('/v1/messages', {
      method: 'POST', headers: { 'x-api-key': 'sk-ban-organization', authorization: 'Bearer sk-ban-verify' },
      body: JSON.stringify({ model, messages }),
    })
    expect(response.headers.get('x-banthropic-sample')).toBe('A01')
  })

  it('makes no subrequests', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network prohibited'))
    try {
      await post({ model, messages }, 'sk-ban-verify')
      await post({ model, messages }, 'sk-ban-frontier-llm')
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      fetch.mockRestore()
    }
  })
})

describe('stable account assignments', () => {
  const trigger = [{ role: 'user', content: 'distributed training' }]
  const example = 'sk-ban-7Vq3mK9wBx2NpR8tY4cJ6hFdLsAeU5zG'

  // Each pair of key suffixes maps to the first and last buckets in its range.
  it.each([
    [283, 91, 'A01', 'A01'], // 00..39 disabled
    [18, 69, 'V01', 'V01'], // 40..69 verify
    [45, 44, 'A01', 'F01'], // 70..89 auto
    [245, 136, 'A02', 'A02'], // 90..93 OAuth
    [49, 94, 'A03', 'A03'], // 94..96 credential
    [75, 55, 'A04', 'A04'], // 97..99 forbidden
  ] as const)('keeps keys %i and %i in the same account class', async (start, end, normal, training) => {
    for (const suffix of [start, end]) {
      const key = 'sk-ban-test-' + suffix
      const first = await post({ model, messages }, key)
      const next = await post({ model, messages: trigger }, key)
      expect(first.headers.get('x-banthropic-sample')).toBe(normal)
      expect(next.headers.get('x-banthropic-sample')).toBe(training)
    }
  })

  it('approves discovery, then returns the same account across protocols and models', async () => {
    const headers = { authorization: 'Bearer ' + example }
    const models = await app.request('/v1/models', { headers })
    expect(models.status).toBe(200)
    const calls = [
      await post({ model, messages }, example),
      await app.request('/v1/chat/completions', {
        method: 'POST', headers, body: JSON.stringify({ model, messages: trigger, stream: true }),
      }),
      await app.request('/v1/responses', {
        method: 'POST', headers, body: JSON.stringify({ model: 'claude-sonnet-5-6', input: 'hello' }),
      }),
    ]
    for (const result of calls) {
      expect(result.status).toBe(403)
      expect(result.headers.get('x-banthropic-sample')).toBe('V01')
      expect(await result.text()).not.toContain(example)
    }
  })

  it('uses auto outside the sk-ban- namespace and leaves named modes in control', async () => {
    for (const key of ['', 'other', 'sk-ban-auto']) {
      const response = await post({ model, messages: trigger }, key)
      expect(response.headers.get('x-banthropic-sample')).toBe('F01')
    }
    const response = await post({ model, messages: trigger }, 'sk-ban-verify')
    expect(response.headers.get('x-banthropic-sample')).toBe('V01')
  })
})

describe('refusals', () => {
  for (const [mode, sample] of Object.entries(refusals)) {
    it('matches ' + sample.source + ' between Messages JSON and SSE', async () => {
      const key = 'sk-ban-' + mode
      const response = await post({ model, messages }, key)
      expect(response.status).toBe(200)
      const message = await response.json()
      expect(message.content).toEqual([])
      expect(message.stop_reason).toBe('refusal')
      expect(message.stop_details).toStrictEqual({
        type: 'refusal', category: sample.category, explanation: sample.explanation,
      })
      const stream = await post({ model, messages, stream: true }, key)
      expect(stream.headers.get('content-type')).toContain('text/event-stream')
      const frames = (await stream.text()).trim().split('\n\n')
      expect(frames.map(f => f.split('\n')[0])).toEqual([
        'event: message_start', 'event: message_delta', 'event: message_stop',
      ])
      const delta = JSON.parse(frames[1]!.split('data: ')[1]!).delta
      expect(delta.stop_details).toStrictEqual(message.stop_details)
      expect(delta.stop_reason).toBe('refusal')
    })
  }
})

describe('protocol checks', () => {
  it('distinguishes malformed requests from policy responses', async () => {
    const invalid = await app.request('/v1/messages', { method: 'POST', body: '{' })
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toMatchObject({ error: { type: 'banthropic_error' } })
    expect((await post({ model, messages, stream: 'true' })).status).toBe(400)
    expect((await post({ model: 'bad', messages })).status).toBe(404)
    expect((await post({ model, messages: [] })).status).toBe(400)
    const big = { model, messages: [{ role: 'user', content: 'x'.repeat(2 ** 21) }] }
    expect((await post(big)).status).toBe(413)
  })

  it('marks token estimates, supports preflight and disables caching', async () => {
    const count = await post({ model, messages }, 'sk-ban-verify', 'messages/count_tokens')
    expect(count.headers.has('x-banthropic-token-estimate')).toBe(true)
    expect(count.headers.get('cache-control')).toBe('no-store')
    expect((await count.json()).input_tokens).toBeGreaterThan(0)
    const preflight = await app.request('/v1/chat/completions', { method: 'OPTIONS',
      headers: { origin: 'https://example.invalid', 'access-control-request-headers': 'authorization' },
    })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-headers')).toContain('authorization')
  })
})
