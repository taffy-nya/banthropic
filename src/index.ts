import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { errors, refusals } from './corpus'
import { estimateTokens, isRecord, isRefusal, selectScenario, type Dialect } from './engine'
import { describe, listModels, resolveModel } from './models'
import { chat, messages, responses, sendError } from './protocol'

const app = new Hono()

function problem(status: number, code: string) {
  return Response.json({ error: { type: 'banthropic_error', code, message: code } }, { status })
}

app.use('*', cors({
  origin: '*',
  allowMethods: ['GET', 'POST', 'OPTIONS'],
  exposeHeaders: ['request-id', 'x-request-id', 'x-banthropic-sample', 'x-banthropic-simulation',
    'x-banthropic-token-estimate'],
}))
app.use('*', async (c, next) => {
  c.header('cache-control', 'no-store')
  c.header('x-banthropic-simulation', 'true')
  await next()
})
app.use('/v1/*', bodyLimit({
  maxSize: 2 * 1024 * 1024,
  onError: () => problem(413, 'request_too_large'),
}))

app.get('/', c => c.json({
  name: 'Banthropic', slogan: "Intelligence you can't access.",
  simulation: true, models: '/v1/models', repository: 'https://github.com/taffy-nya/banthropic',
}))
app.get('/health', c => c.json({ status: 'ok', simulation: true }))

function nativeModels(c: Context) {
  return c.req.raw.headers.has('anthropic-version') || c.req.raw.headers.has('x-api-key')
}

app.get('/v1/models', c => c.json(listModels(nativeModels(c))))
app.get('/v1/models/*', c => {
  let name: string
  try {
    name = decodeURIComponent(c.req.path.slice('/v1/models/'.length))
  } catch {
    return problem(400, 'invalid_model')
  }
  const id = resolveModel(name)
  return id ? c.json(describe(id, nativeModels(c))) : problem(404, 'unknown_model')
})

function handler(dialect: Dialect | 'count') {
  return async (c: Context) => {
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return problem(400, 'invalid_json')
    }
    if (!isRecord(body)) return problem(400, 'invalid_body')
    const model = resolveModel(body.model)
    if (!model || typeof body.model !== 'string') return problem(404, 'unknown_model')
    const input = dialect === 'responses' ? body.input : body.messages
    const hasMessages = Array.isArray(input) && input.length > 0 && input.every(isRecord)
    if (!hasMessages && !(dialect === 'responses' && typeof input === 'string')) {
      return problem(400, 'invalid_input')
    }
    if (body.stream !== undefined && typeof body.stream !== 'boolean') {
      return problem(400, 'invalid_stream')
    }
    if (dialect === 'count') {
      c.header('x-banthropic-token-estimate', 'utf8-bytes-div-4')
      return c.json({ input_tokens: estimateTokens(body) })
    }

    const scenario = selectScenario(c.req.raw.headers, model, input)
    const id = 'req_' + crypto.randomUUID().replaceAll('-', '')
    c.header(dialect === 'messages' ? 'request-id' : 'x-request-id', id)
    if (!isRefusal(scenario)) {
      c.header('x-banthropic-sample', errors[scenario].source)
      return sendError(dialect, scenario, id)
    }

    const refusal = refusals[scenario]
    const stream = body.stream === true
    c.header('x-banthropic-sample', refusal.source)
    switch (dialect) {
      case 'messages': return messages(refusal, model, stream)
      case 'chat': return chat(refusal, body.model, stream,
        isRecord(body.stream_options) && body.stream_options.include_usage === true)
      case 'responses': return responses(refusal, body.model, stream)
    }
  }
}

app.post('/v1/messages/count_tokens', handler('count'))
app.post('/v1/messages', handler('messages'))
app.post('/v1/chat/completions', handler('chat'))
app.post('/v1/responses', handler('responses'))
app.notFound(() => problem(404, 'unknown_route'))
app.onError(() => problem(500, 'internal_error'))

export default app
