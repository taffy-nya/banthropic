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

const questionMark = /[?？؟¿﹖⁇⁈⁉‽❓❔՞፧]/u

function autoScenario(model: string, input: unknown): Scenario {
  // The requested model identifies the stage even if the client sends a new turn.
  if (model === 'claude-opus-5') return 'disabled'
  if (model === 'claude-opus-5-5' || questionMark.test(lastUserText(input)) || Math.random() < 0.25) {
    return 'frontier-llm'
  }

  const roll = Math.random()
  if (roll < 0.35) return 'disabled'
  if (roll < 0.65) return 'verify'
  if (roll < 0.80) return 'forbidden'
  if (roll < 0.90) return 'oauth'
  return 'credential'
}

export function selectScenario(headers: Headers, model: string, input: unknown): Scenario {
  const key = headers.get('x-api-key') ?? headers.get('authorization')?.replace(/^Bearer +/i, '') ?? ''
  const mode = key.startsWith('sk-ban-') ? key.slice(7).replaceAll('_', '-') : 'auto'
  if (mode === 'random') return pool[Math.floor(Math.random() * pool.length)]!
  if (mode === 'frontier') return 'frontier-llm'
  if (mode === 'organization') return 'disabled'
  if (mode === 'fable' && model !== 'claude-fable-5') return 'disabled'
  if (isScenario(mode)) return mode

  return autoScenario(model, input)
}

export function estimateTokens(body: Input): number {
  const serialized = JSON.stringify([body.system, body.tools, body.messages])
  return Math.ceil(new TextEncoder().encode(serialized).length / 4)
}
