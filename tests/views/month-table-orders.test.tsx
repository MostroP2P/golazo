/** The completed-orders columns of the month table (SPEC 5.7, 6.1 item 7). */
import { describe, expect, test } from 'vitest'
import { render, screen } from '@testing-library/preact'
import { Tablero } from '~/views/Tablero'
import { appView, snapshot } from '../helpers/app'
import { series } from '../helpers/sources'

describe('completed orders in the month table', () => {
  test('the month table shows the completed orders expected, so far and projected', () => {
    render(<Tablero app={appView()} />)
    for (const name of [
      'Órdenes esperadas',
      'Órdenes en el mes',
      'Proyección de órdenes',
    ]) {
      expect(screen.getByRole('columnheader', { name })).toBeTruthy()
    }
    const december = screen
      .getByRole('rowheader', { name: /diciembre 2026/ })
      .closest('tr')!
    expect(december.textContent).toContain('1.504')
    const base = screen.getByText('Base (sep–nov 2026)').closest('tr')!
    expect(base.textContent).toContain('1.278')
  })

  /** The snapshot with the 2026 and 2027 monthly orders series replaced. */
  function withOrders(rows2026: (string | number)[][], rows2027: (string | number)[][]) {
    const snap = snapshot()
    const live = snap.documents.get('series:orders:monthly:2026')!
    const documents = new Map(snap.documents)
    if (live.status !== 'live') throw new Error('expected a live orders document')
    const doc = (rows: (string | number)[][]) => ({
      ...live,
      envelope: { ...live.envelope, payload: series(['created', 'completed'], rows) },
    })
    documents.set('series:orders:monthly:2026', doc(rows2026))
    documents.set('series:orders:monthly:2027', doc(rows2027))
    return documents
  }

  const cells = (month: RegExp) =>
    [...screen.getByRole('rowheader', { name: month }).closest('tr')!.children].map(
      (cell) => cell.textContent,
    )
  // Columns: 8 expected, 9 so far, 10 projected (0 is the month).
  const EXPECTED = 8
  const SO_FAR = 9
  const PROJECTED = 10

  test('a month in progress shows expected, so far and projected in their own cells', () => {
    // Arrange: 600 completed in the first ten days of January, December closed at 1,600.
    const documents = withOrders([['2026-12', 7000, 1600]], [['2027-01', 3000, 600]])

    // Act
    render(
      <Tablero app={appView({ now: Date.parse('2027-01-11T00:00:00Z'), documents })} />,
    )

    // Assert
    const january = cells(/enero 2027/)
    expect(january[EXPECTED]).toBe('1.768')
    expect(january[SO_FAR]).toBe('600')
    expect(january[PROJECTED]).toBe('1.860proy.')
    const december = cells(/diciembre 2026/)
    expect(december[EXPECTED]).toBe('1.504')
    expect(december[SO_FAR]).toBe('1.600')
    expect(december[PROJECTED]).toBe('')
  })

  test('an unverified orders document says why and shows no count', () => {
    const snap = snapshot()
    const documents = new Map(snap.documents)
    documents.set('series:orders:monthly:2026', { status: 'unverified', reason: 'hash' })

    render(
      <Tablero app={appView({ now: Date.parse('2026-12-11T00:00:00Z'), documents })} />,
    )

    const december = cells(/diciembre 2026/)
    expect(december[SO_FAR]).toBe('No verificado (el hash no coincide con el índice)')
    expect(december[PROJECTED]).toBe('')
  })
})
