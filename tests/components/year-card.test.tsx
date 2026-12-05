import { describe, expect, test } from 'vitest'
import { render, screen } from '@testing-library/preact'
import { YearCard } from '~/components/YearCard'
import { buildBoard } from '~/model/board'
import type { KnownPrices } from '~/price/choose'
import type { Payload } from '~/nostr/documents'
import { at, realPlan } from '../helpers/plan'
import { fixturePayloads, series, sourcesFrom } from '../helpers/sources'

/** A 2027 dev-fee series with December 2026's total and full coverage. */
function devFees(total: number): Payload {
  return {
    ...series(['total_sats', 'coverage'], [['2026-12', total, 1]]),
    columns: [
      { name: 'date', unit: 'date' },
      { name: 'total_sats', unit: 'sats' },
      { name: 'coverage', unit: 'ratio' },
    ],
  }
}

/** The board on 2 January 2027, with December's fee covering up to `feeCoverage`. */
function januarySecond(feeCoverage: string | null) {
  const d = 'series:dev-fees:monthly:2026'
  const base = sourcesFrom(new Map([...fixturePayloads(), [d, devFees(350_000)]]))
  const source = (doc: string) => {
    const s = base(doc)
    return feeCoverage !== null && s.status === 'ok' && doc === d
      ? { ...s, coverage: Date.parse(feeCoverage) }
      : s
  }
  const noPrices: KnownPrices = { closed: new Map(), current: { status: 'failed' } }
  return buildBoard({
    plan: realPlan(),
    now: at('2027-01-02T00:00:00Z'),
    source,
    prices: noPrices,
    restated: new Map(),
  })
}

describe('the year card’s closed months', () => {
  test('a month the index has closed but the fee has not reads as closed and provisional', () => {
    // Arrange: December's fee only reaches the 21st.
    const board = januarySecond('2026-12-21T00:00:00Z')

    // Act
    render(<YearCard board={board} />)

    // Assert
    expect(screen.getByText('1 mes cerrado aún provisional')).toBeTruthy()
    expect(screen.queryByText('Aún no cierra ningún mes')).toBeNull()
    expect(screen.queryByText('0 de 0')).toBeNull()
  })

  test('a closed month with its closing data is counted', () => {
    render(<YearCard board={januarySecond(null)} />)
    expect(screen.queryByText(/aún provisional/)).toBeNull()
    expect(screen.queryByText('Aún no cierra ningún mes')).toBeNull()
  })
})
