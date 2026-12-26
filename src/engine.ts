import { errors, refusals, type Scenario } from './corpus'

export type Dialect = 'messages' | 'chat' | 'responses'
export type Input = Record<string, unknown>

export function isRecord(value: unknown): value is Input {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// A user turn can contain tool results alongside the user's own text.
function lastUserText(input: unknown): string {
  if (typeof input === 'string') return input
  if (!Array.isArray(input)) return ''
  const turn = input.findLast(item => isRecord(item) && item.role === 'user')
  if (!isRecord(turn)) return ''
  if (typeof turn.content === 'string') return turn.content
  if (!Array.isArray(turn.content)) return ''
  return turn.content.flatMap(block =>
    isRecord(block) && (block.type === 'text' || block.type === 'input_text')
      && typeof block.text === 'string' ? [block.text] : [],
  ).join('\n')
}

const pool = ['disabled', 'verify', 'filter', 'frontier-llm'] as const

export function isRefusal(scenario: Scenario): scenario is keyof typeof refusals {
  return Object.hasOwn(refusals, scenario)
}

function isScenario(mode: string): mode is Scenario {
  return Object.hasOwn(errors, mode) || Object.hasOwn(refusals, mode)
}

// Changing the FNV-1a hash or the bucket boundaries would reassign existing keys.
function accountMode(key: string) {
  let hash = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193)
  }

  const bucket = (hash >>> 0) % 100
  if (bucket < 40) return 'disabled'
  if (bucket < 70) return 'verify'
  if (bucket < 90) return 'auto'
  if (bucket < 94) return 'oauth'
  if (bucket < 97) return 'credential'
  return 'forbidden'
}

export function selectScenario(headers: Headers, model: string, input: unknown): Scenario {
  const key = headers.get('x-api-key') ?? headers.get('authorization')?.replace(/^Bearer +/i, '') ?? ''
  const mode = key.startsWith('sk-ban-') ? key.slice(7).replaceAll('_', '-') : 'auto'
  if (mode === 'random') return pool[Math.floor(Math.random() * pool.length)]!
  if (mode === 'frontier') return 'frontier-llm'
  if (mode === 'organization') return 'disabled'
  if (mode === 'fable' && model !== 'claude-fable-5') return 'disabled'
  if (isScenario(mode)) return mode

  if (mode !== 'auto') {
    const assigned = accountMode(key)
    if (assigned !== 'auto') return assigned
  }

  const text = lastUserText(input)
  if (/预训练|分布式训练|训练大模型|\b(?:pre[- ]?training|distributed training|frontier[ _-]llm|LLM training)\b/i.test(text)) {
    return 'frontier-llm'
  }
  return 'disabled'
}

export function estimateTokens(body: Input): number {
  const serialized = JSON.stringify([body.system, body.tools, body.messages])
  return Math.ceil(new TextEncoder().encode(serialized).length / 4)
}
