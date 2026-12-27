import { afterEach, describe, expect, it, vi } from 'vitest'
import app from '../src/index'
import { errors, refusals } from '../src/corpus'
import { selectScenario } from '../src/engine'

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
  afterEach(() => vi.restoreAllMocks())

  it('only checks the last user text, ignoring tools, earlier messages and system prompts', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const trigger = { role: 'user', content: [{ type: 'text', text: '你好？' }] }
    const tool = { role: 'user', content: [
      { type: 'tool_result', content: 'what?' }, { type: 'text', text: '继续' },
    ] }
    expect((await post({ model, messages: [trigger] })).status).toBe(200)
    expect((await post({ model, messages: [trigger, ...messages] })).status).toBe(403)
    expect((await post({ model, messages: [tool], system: 'why?' })).status).toBe(403)
    expect((await post({ model, messages: [trigger] }, 'sk-ban-disabled')).status).toBe(400)
  })

  it('does not select a historical model error on unrelated models', async () => {
    expect((await post({ model, messages }, 'sk-ban-fable')).status).toBe(400)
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

describe('automatic scenarios', () => {
  const example = 'sk-ban-d2a7b7bac7967e31517360df814054351be584ff'
  const headers = new Headers({ 'x-api-key': example })
  afterEach(() => vi.restoreAllMocks())

  it.each(['你好？', 'Hello?', 'كيف حالك؟', '¿Hola', 'Really⁈', '❓'])(
    'flags %s even when the random check would pass', text => {
      vi.spyOn(Math, 'random').mockReturnValue(0.99)
      expect(selectScenario(headers, 'claude-opus-5-6', text)).toBe('frontier-llm')
    },
  )

  it('draws a new outcome for each message on the same key', () => {
    const random = vi.spyOn(Math, 'random')
    const run = () => selectScenario(headers, 'claude-opus-5-6', messages)
    random.mockReturnValueOnce(0.24999)
    expect(run()).toBe('frontier-llm')
    for (const [roll, expected] of [
      [0, 'disabled'], [0.34999, 'disabled'],
      [0.35, 'verify'], [0.64999, 'verify'],
      [0.65, 'forbidden'], [0.79999, 'forbidden'],
      [0.8, 'oauth'], [0.89999, 'oauth'],
      [0.9, 'credential'], [0.99999, 'credential'],
    ] as const) {
      random.mockReturnValueOnce(0.25).mockReturnValueOnce(roll)
      expect(run()).toBe(expected)
    }
  })

  it('uses auto for ordinary keys and has no training keyword shortcut', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    for (const key of ['', 'other', 'sk-ban-auto', 'sk-ban-constructor', 'sk-ban-test-283', example]) {
      const auth = new Headers({ authorization: 'Bearer ' + key })
      expect(selectScenario(auth, 'claude-opus-5-6', '预训练 LLM training')).toBe('verify')
      expect(selectScenario(auth, 'claude-opus-5-6', '?')).toBe('frontier-llm')
    }
  })

  it('follows the requested model even when the next turn has no question mark', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const ask = (model: string, content: string) =>
      post({ model, messages: [{ role: 'user', content }] }, example)
    for (const res of [
      await ask('anthropic/claude-opus-5-6', 'Hello?'),
      await ask('claude-opus-5.5', '继续完成'),
    ]) {
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({
        stop_reason: 'refusal', stop_details: { category: 'frontier_llm' },
      })
    }
    const final = await ask('claude-opus-5', 'Hello?')
    expect(final.status).toBe(400)
    expect(await final.json()).toMatchObject({ error: { message: 'This organization has been disabled.' } })
  })

  it('recognizes ordinary bearer keys on both OpenAI endpoints', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const request = (path: string, body: object) => app.request('/v1/' + path, {
      method: 'POST', headers: { authorization: 'Bearer ' + example },
      body: JSON.stringify({ model, ...body }),
    })
    const chat = await request('chat/completions', { messages: [{ role: 'user', content: '?' }] })
    const response = await request('responses', {
      input: [{ role: 'user', content: [{ type: 'input_text', text: '今天几号？' }] }],
    })
    for (const result of [chat, response]) {
      expect(result.headers.get('x-banthropic-sample')).toBe('F01')
      expect(await result.text()).not.toContain(example)
    }
  })

  it('gives named keys and blind draws precedence over the model and question', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.55)
    for (const [key, scenario] of [['random', 'filter'], ['verify', 'verify'], ['frontier', 'frontier-llm']]) {
      const auth = new Headers({ 'x-api-key': 'sk-ban-' + key })
      expect(selectScenario(auth, 'claude-opus-5', '?')).toBe(scenario)
      expect(selectScenario(auth, 'claude-opus-5-5', '?')).toBe(scenario)
    }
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
