import { describe, expect, test } from 'vitest'
import { render, screen } from '@testing-library/preact'
import { Tablero } from '~/views/Tablero'
import type { DocState } from '~/store/store'
import type { Payload } from '~/nostr/documents'
import { appView, snapshot } from '../helpers/app'
import { series } from '../helpers/sources'

describe('the board view, from the real snapshot', () => {
  test('answers the four questions: state, accumulated, projection, distance to the goal', () => {
    // Act
    render(<Tablero app={appView()} />)

    // Assert
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Antes del plan · noviembre 2026',
    )
    expect(screen.getAllByText(/355\.908/).length).toBeGreaterThan(0)
    expect(screen.getByText(/Avance desde la base a la meta final/)).toBeTruthy()
    expect(screen.getByText(/Primera meta: 360\.000 sats/)).toBeTruthy()
    expect(screen.getByText('Órdenes completadas por día')).toBeTruthy()
  })

  test('names the price behind every USD figure', () => {
    render(<Tablero app={appView()} />)
    expect(screen.getAllByText(/Yadio, precio actual/).length).toBeGreaterThan(0)
  })

  test('the month table has the base and twelve plan months, with headers', () => {
    render(<Tablero app={appView()} />)
    const table = screen.getByRole('table')
    expect(table.querySelectorAll('tbody tr')).toHaveLength(13)
    expect(screen.getByRole('columnheader', { name: 'Meta (USD ref.)' })).toBeTruthy()
    expect(screen.getByText('Base (sep–nov 2026)')).toBeTruthy()
  })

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

  test('shows the quarter closes as pending before the plan', () => {
    render(<Tablero app={appView()} />)
    expect(screen.getAllByText('Pendiente')).toHaveLength(4)
  })

  test('says no month has closed yet instead of a bare "0 de 0" before the first close', () => {
    render(<Tablero app={appView()} />)
    expect(screen.getByText('Aún no cierra ningún mes')).toBeTruthy()
    expect(screen.queryByText('0 de 0')).toBeNull()
  })

  test('warns when the index is more than six hours old', () => {
    const createdAt = Math.floor(Date.now() / 1000) - 7 * 3600
    render(<Tablero app={appView({ createdAt })} />)
    expect(screen.getByText(/Datos con 7 h de antigüedad/)).toBeTruthy()
  })

  test('raises the alarm past 24 hours, on the projection itself', () => {
    const createdAt = Math.floor(Date.now() / 1000) - 30 * 3600
    render(<Tablero app={appView({ createdAt })} />)
    expect(screen.getByText(/Alarma: los datos tienen 30 h/)).toBeTruthy()
  })

  test('says when every price source failed', () => {
    render(
      <Tablero
        app={appView({ prices: { closed: new Map(), current: { status: 'failed' } } })}
      />,
    )
    expect(screen.getByText(/Precio de BTC no disponible/)).toBeTruthy()
  })
})

describe('the board during the plan', () => {
  type Rows = [string, number | null, number][]

  /** The real 2026 monthly document with its payload swapped for `rows`. */
  function devFeesDoc(rows: Rows): DocState {
    const live = snapshot().documents.get('series:dev-fees:monthly:2026')!
    if (live.status !== 'live') throw new Error('the snapshot lacks the 2026 dev fees')
    const payload: Payload = {
      ...series(['total_sats', 'coverage'], rows),
      columns: [
        { name: 'date', unit: 'date' },
        { name: 'total_sats', unit: 'sats' },
        { name: 'coverage', unit: 'ratio' },
      ],
    }
    return { ...live, envelope: { ...live.envelope, payload } }
  }

  function withDevFees(rows: Rows, extra: Record<string, DocState> = {}) {
    const documents = new Map(snapshot().documents)
    documents.set('series:dev-fees:monthly:2027', devFeesDoc(rows))
    for (const [d, state] of Object.entries(extra)) documents.set(d, state)
    return documents
  }

  test('a red month pair raises the review banner', () => {
    const documents = withDevFees([
      ['2027-01', 100_000, 1],
      ['2027-02', 100_000, 1],
    ])
    // Every price source failed, so the reference stands in and the lights are final.
    const prices = {
      closed: new Map(
        ['2026-12', '2027-01', '2027-02'].map((m) => [m, { status: 'failed' as const }]),
      ),
      current: { status: 'failed' as const },
    }
    render(
      <Tablero
        app={appView({ now: Date.parse('2027-03-10T00:00:00Z'), documents, prices })}
      />,
    )
    expect(screen.getByRole('alert').textContent).toContain(
      'Dos meses seguidos bajo el piso',
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Mes 4 del plan · marzo 2027',
    )
  })

  test('a month in course is labelled projected; partial coverage says so', () => {
    const documents = withDevFees([['2027-02', 300_000, 0.9]])
    render(
      <Tablero app={appView({ now: Date.parse('2027-02-20T00:00:00Z'), documents })} />,
    )
    expect(screen.getAllByText(/proyectado/).length).toBeGreaterThan(0)
    expect(screen.getByText(/Cobertura parcial de pagos: 90,0 %/)).toBeTruthy()
  })

  test('the year to date is written in full sats, not rounded to millions', () => {
    // Arrange: actual = 100,000 + 49,433 (the snapshot has no December fee);
    // targets so far = 360,000 + 436,000 + 528,000 × 14 / 28 = 1,060,000
    const documents = withDevFees([
      ['2027-01', 100_000, 1],
      ['2027-02', 49_433, 1],
    ])

    // Act
    render(
      <Tablero app={appView({ now: Date.parse('2027-02-15T00:00:00Z'), documents })} />,
    )

    // Assert
    const fact = screen.getByText('Acumulado del plan').parentElement!
    expect(fact.textContent).toContain('149.433 sats')
    expect(fact.textContent).toContain('Meta a hoy (al ritmo del plan): 1.060.000 sats')
    expect(fact.textContent).not.toMatch(/ M/)
  })

  test('the year to date says how far behind the target so far it is, in words', () => {
    // Arrange: 350,000 + 100,000 against 360,000 + 436,000 × 15.5 / 31 = 578,000
    const documents = withDevFees([['2027-01', 100_000, 1]], {
      'series:dev-fees:monthly:2026': devFeesDoc([
        ['2026-11', 300_000, 1],
        ['2026-12', 350_000, 1],
      ]),
    })

    // Act
    render(
      <Tablero app={appView({ now: Date.parse('2027-01-16T12:00:00Z'), documents })} />,
    )

    // Assert
    const fact = screen.getByText('Acumulado del plan').parentElement!
    expect(fact.textContent).toContain('128.000 sats por detrás del ritmo')
    expect(fact.textContent).toContain('Meta del año: 15.309.000 sats · 2,9 % logrado')
  })

  test('with a month missing, the year to date claims no shortfall it cannot know', () => {
    // Arrange: December absent; 149,433 against 1,060,000 so far
    const documents = withDevFees([
      ['2027-01', 100_000, 1],
      ['2027-02', 49_433, 1],
    ])

    // Act
    render(
      <Tablero app={appView({ now: Date.parse('2027-02-15T00:00:00Z'), documents })} />,
    )

    // Assert
    const fact = screen.getByText('Acumulado del plan').parentElement!
    expect(fact.textContent).not.toMatch(/por detrás|por delante/)
    // 149,433 / 15,309,000 = 0.976 %: a lower bound rounds down, not up to 1,0 %
    expect(fact.textContent).toContain('al menos 0,9 % logrado')
  })

  test('with a month missing, being ahead is said as a lower bound', () => {
    // Arrange: December absent; 500,000 against 360,000 + 436,000 × 9 / 31 = 486,580.6
    const documents = withDevFees([['2027-01', 500_000, 1]])

    // Act
    render(
      <Tablero app={appView({ now: Date.parse('2027-01-10T00:00:00Z'), documents })} />,
    )

    // Assert
    const fact = screen.getByText('Acumulado del plan').parentElement!
    expect(fact.textContent).toContain('al menos 13.419 sats por delante del ritmo')
  })

  test('an unverified series shows why and no figure', () => {
    const documents = withDevFees([], {
      'series:dev-fees:monthly:2027': { status: 'unverified', reason: 'hash' },
    })
    render(
      <Tablero app={appView({ now: Date.parse('2027-02-20T00:00:00Z'), documents })} />,
    )
    expect(
      screen.getAllByText('No verificado (el hash no coincide con el índice)').length,
    ).toBeGreaterThan(0)
  })

  test('a missing series says no relay delivered it', () => {
    const documents = withDevFees([], {
      'series:dev-fees:monthly:2027': { status: 'unavailable' },
    })
    render(
      <Tablero app={appView({ now: Date.parse('2027-02-20T00:00:00Z'), documents })} />,
    )
    expect(
      screen.getAllByText(
        'No disponible: ningún relay entregó series:dev-fees:monthly:2027',
      ).length,
    ).toBeGreaterThan(0)
  })

  test('a restated closed month carries the notice', () => {
    const documents = withDevFees([['2027-01', 450_000, 1]])
    const before: Payload = {
      ...series(['total_sats'], [['2027-01', 400_000]]),
    }
    const restated = new Map([
      [
        'series:dev-fees:monthly:2027',
        { because: 'backfill', fromRevision: 1, toRevision: 2, previous: before },
      ],
    ])
    render(
      <Tablero
        app={appView({ now: Date.parse('2027-02-01T00:00:00Z'), documents, restated })}
      />,
    )
    expect(screen.getAllByTitle('Re-calculado: backfill').length).toBeGreaterThan(0)
  })

  test('after the plan the card shows the result', () => {
    render(<Tablero app={appView({ now: Date.parse('2028-01-10T00:00:00Z') })} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Cierre del plan · noviembre 2027',
    )
  })
})

describe('the board’s empty and error states (SPEC 6.3)', () => {
  test('loading: skeletons and one accessible message', () => {
    render(<Tablero app={{ ...appView(), boot: { status: 'loading' }, board: null }} />)
    expect(screen.getByRole('status').textContent).toBe('Cargando datos de bestiario')
  })

  test('no verified index: an error, a link to the trust page, and no figure', () => {
    render(
      <Tablero
        app={{ ...appView(), boot: { status: 'failed', reason: 'timeout' }, board: null }}
      />,
    )
    expect(screen.getByRole('alert').textContent).toContain(
      'No se pudo obtener un índice verificado',
    )
    expect(screen.getByRole('link', { name: 'Verificación' }).getAttribute('href')).toBe(
      '#/confianza',
    )
    expect(screen.queryByText(/sats/)).toBeNull()
  })

  test('invalid plan: the validation errors and no light', () => {
    render(
      <Tablero
        app={{
          ...appView(),
          plan: { ok: false, errors: ['months[4]: pisoSats must be below metaSats'] },
        }}
      />,
    )
    expect(screen.getByText('months[4]: pisoSats must be below metaSats')).toBeTruthy()
    expect(screen.queryByText('En meta')).toBeNull()
  })
})

describe('a provisional month in the table', () => {
  test('keeps its "projected" label once the archive has moved past it', () => {
    const snap = snapshot()
    const live = snap.documents.get('series:dev-fees:monthly:2026')!
    const documents = new Map(snap.documents)
    if (live.status === 'live') {
      documents.set('series:dev-fees:monthly:2026', {
        ...live,
        envelope: {
          ...live.envelope,
          payload: series(['total_sats'], [['2026-12', 350_000]]),
        },
      })
    }
    // The fee document reaches only the 21st of December.
    render(
      <Tablero
        app={appView({
          now: Date.parse('2027-01-02T00:00:00Z'),
          documents,
          coverage: { 'series:dev-fees:monthly:2026': '2026-12-21T00:00:00.000Z' },
        })}
      />,
    )
    const row = screen.getByRole('rowheader', { name: /diciembre 2026/ }).closest('tr')!
    expect(row.textContent).toContain('proyectado')
  })
})

describe('the completion rate’s breakdown', () => {
  /** The real 2026 monthly orders document, with the outcome columns added to November. */
  function ordersDoc(): DocState {
    const live = snapshot().documents.get('series:orders:monthly:2026')!
    if (live.status !== 'live') throw new Error('the snapshot lacks the 2026 orders')
    const base = series(
      [
        'created',
        'completed',
        'untaken',
        'untaken_rate',
        'not_completed',
        'not_completed_rate',
      ],
      [['2026-11', 6525, 1461, 4200, 0.72, 310, 0.053]],
    )
    const payload: Payload = {
      ...base,
      columns: base.columns.map((column) =>
        column.name.endsWith('_rate') ? { ...column, unit: 'ratio' as const } : column,
      ),
    }
    return { ...live, envelope: { ...live.envelope, payload } }
  }

  test('says how many orders went untaken and how many were taken but not completed', () => {
    // Arrange
    const documents = new Map(snapshot().documents)
    documents.set('series:orders:monthly:2026', ordersDoc())

    // Act
    render(<Tablero app={appView({ documents })} />)

    // Assert
    expect(screen.getByText('No tomadas: 4.200 · 72,0 % de las cerradas')).toBeTruthy()
    expect(screen.getByText('No completadas: 310 · 5,3 % de las cerradas')).toBeTruthy()
  })

  test('adds nothing while the published series predates the breakdown', () => {
    render(<Tablero app={appView()} />)

    expect(screen.queryByText(/No tomadas/)).toBeNull()
    expect(screen.queryByText(/No completadas/)).toBeNull()
  })
})

describe('completed orders in the month table', () => {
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
