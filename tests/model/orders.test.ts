/** Completed orders in the month: expected, so far and projected (SPEC 5.7). */
import { describe, expect, test } from 'vitest'
import { buildBoard } from '~/model/board'
import { judged } from '~/model/months'
import type { BoardInput } from '~/model/rows'
import type { Payload } from '~/nostr/documents'
import { at, realPlan } from '../helpers/plan'
import { fixturePayloads, series, sourcesFrom } from '../helpers/sources'

const plan = realPlan()
const payloads = fixturePayloads()

function input(now: string, overrides: Partial<BoardInput> = {}): BoardInput {
  return {
    plan,
    now: at(now),
    source: sourcesFrom(payloads),
    prices: { closed: new Map(), current: { status: 'failed' } },
    restated: new Map(),
    ...overrides,
  }
}

function withDocs(docs: Record<string, Payload>): Map<string, Payload> {
  return new Map([...payloads, ...Object.entries(docs)])
}

describe('completed orders in the month: expected, so far, projected', () => {
  test('November counts 1,461 so far, projected over its days, against the base', () => {
    const board = buildBoard(input('2026-11-27T18:37:00Z'))
    const orders = board.current.orders
    expect(orders.done).toBe(1461)
    expect(orders.target).toBe(1278)
    expect(orders.evaluation.kind).toBe('projected')
    expect(judged(orders.evaluation)).toBeCloseTo((1461 * 30) / 26.776, 0)
    expect(orders.ok).toBe(true)
  })

  test('December in progress is projected to 1,550 against the 1,504 the plan expects', () => {
    // Arrange: 500 completed in the first ten days of December.
    const docs = withDocs({
      'series:orders:monthly:2026': series(
        ['created', 'completed'],
        [['2026-12', 2000, 500]],
      ),
    })

    // Act
    const board = buildBoard(input('2026-12-11T00:00:00Z', { source: sourcesFrom(docs) }))

    // Assert
    const orders = board.current.orders
    expect(orders.done).toBe(500)
    expect(orders.target).toBe(1504)
    expect(judged(orders.evaluation)).toBe(1550)
    expect(orders.ok).toBe(true)
  })

  test('falls short when the projection is under what the plan expects', () => {
    const docs = withDocs({
      'series:orders:monthly:2026': series(
        ['created', 'completed'],
        [['2026-12', 2000, 300]],
      ),
    })
    const board = buildBoard(input('2026-12-11T00:00:00Z', { source: sourcesFrom(docs) }))
    expect(judged(board.current.orders.evaluation)).toBe(930)
    expect(board.current.orders.ok).toBe(false)
  })

  test('a future month carries only what the plan expects', () => {
    const board = buildBoard(input('2026-11-27T18:37:00Z'))
    const january = board.rows.find((r) => r.month === '2027-01')!
    expect(january.orders.target).toBe(1768)
    expect(january.orders.done).toBeNull()
    expect(january.orders.evaluation.kind).toBe('future')
    expect(january.orders.ok).toBeNull()
  })
})
