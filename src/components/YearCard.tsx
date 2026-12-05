/** The year at a glance: SPEC 5.8, and the review banner when it applies. */
import { t } from '~/i18n'
import type { Board } from '~/model/board'
import { REQUIRED_GROWTH } from '~/model/indicators'
import {
  formatChange,
  formatMonthShort,
  formatPercent,
  formatPercentFloor,
  formatSats,
  formatSatsFloor,
} from '~/model/format'

/** Ahead or behind the target so far, in words and with its own icon, never colour alone. */
function Gap({
  gap,
  isLowerBound,
}: {
  readonly gap: number
  readonly isLowerBound: boolean
}) {
  const ahead = gap >= 0
  // Being ahead with a month missing is a minimum: round it down, never up.
  const sats = isLowerBound ? formatSatsFloor(gap) : formatSats(Math.abs(gap))
  const text = ahead ? t.accumulatedAhead(sats) : t.accumulatedBehind(sats)
  return (
    <span class={`fact__gap ${ahead ? 'good' : 'bad'}`}>
      <span aria-hidden="true">{ahead ? '▲' : '▼'}</span>{' '}
      {isLowerBound ? t.atLeast(text) : text}
    </span>
  )
}

export function YearCard({ board }: { readonly board: Board }) {
  const year = board.year
  const acc = year.accumulated
  const growthOk = year.growth === null ? null : year.growth >= REQUIRED_GROWTH
  return (
    <section class="glass card" aria-labelledby="year-title">
      <p class="eyebrow">{t.year}</p>
      <h2 class="section-title" id="year-title">
        {t.planName}
      </h2>
      <dl class="facts">
        <div class="fact">
          <dt>{t.closedLabel}</dt>
          <dd>
            {year.closedOnTarget.total > 0
              ? t.closedOnTarget(year.closedOnTarget.green, year.closedOnTarget.total)
              : year.provisionalClosed > 0
                ? t.provisionalClosed(year.provisionalClosed)
                : t.noClosedMonths}
          </dd>
        </div>
        <div class="fact">
          <dt>{t.growthVs(formatMonthShort(year.previousMonth))}</dt>
          <dd class={growthOk === null ? '' : growthOk ? 'good' : 'bad'}>
            {formatChange(year.growth)}
            <span class="fact__note">
              {t.growthNeeded(formatChange(REQUIRED_GROWTH))}
            </span>
          </dd>
        </div>
        {year.requiredRate !== null ? (
          <div class="fact">
            <dt>{t.requiredRate}</dt>
            <dd>
              {formatChange(year.requiredRate)}
              <span class="fact__note">{t.perMonth}</span>
            </dd>
          </div>
        ) : null}
        <div class="fact fact--stack">
          <dt>{t.accumulated}</dt>
          {board.stage === 'before' ? (
            <dd>
              {formatSats(0)} sats
              <span class="fact__note">{t.planStartsOn}</span>
              <span class="fact__note">
                {t.accumulatedAnnual(formatSats(acc.annual))}
              </span>
            </dd>
          ) : (
            <dd>
              {formatSats(acc.actual)} sats
              <span class="fact__note">
                {t.accumulatedTarget(formatSats(acc.target))}
              </span>
              {acc.gap !== null ? (
                <Gap gap={acc.gap} isLowerBound={acc.isLowerBound} />
              ) : null}
              <span class="fact__note">
                {t.accumulatedShare(
                  formatSats(acc.annual),
                  acc.isLowerBound
                    ? t.atLeast(formatPercentFloor(acc.share))
                    : formatPercent(acc.share),
                )}
              </span>
            </dd>
          )}
        </div>
      </dl>
      {acc.missing.length > 0 ? (
        <p class="notice notice--info small">
          {t.accumulatedMissing(acc.missing.map(formatMonthShort).join(', '))}
        </p>
      ) : null}
    </section>
  )
}
