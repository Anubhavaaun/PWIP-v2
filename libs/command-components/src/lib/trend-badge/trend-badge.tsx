import './trend-badge.css';

export type TrendDirection = 'up' | 'down' | 'stable';

export interface TrendBadgeProps {
  /** Which way the metric moved — purely directional, says nothing yet about whether that's good news. */
  direction: TrendDirection;
  /** Pre-formatted change figure — e.g. `"+4.2%"`, `"−1.8 pts"`, `"No change vs. last period"`. Same "caller formats, component presents" contract `<SummaryCard>`'s `value` documents — the figures this badge sits beside span percentages, point deltas, and counts, and a one-size formatter here would under-serve all of them. */
  label: string;
  /**
   * Whether "up" should read as good news. Most of this platform's metrics
   * follow the conventional mapping (`up` = positive, e.g. utilization,
   * approval rate) — but several read the OTHER way (a RISING overallocation
   * count, critical-shortage count, or open-alert count is bad news, not
   * good). Rather than forcing every caller to pre-translate direction into
   * tone, this single boolean flips the mapping for "inverse" metrics —
   * exactly the kind of small, explicit escape hatch `toneForOverallocated`'s
   * header argues for over a re-derived, ambiguous default. Defaults to the
   * conventional mapping.
   */
  invert?: boolean;
}

const DIRECTION_GLYPHS: Record<TrendDirection, string> = {
  up: '▲',
  down: '▼',
  stable: '▬',
};

const DIRECTION_WORDS: Record<TrendDirection, string> = {
  up: 'Trending up',
  down: 'Trending down',
  stable: 'Holding steady',
};

/**
 * Maps `(direction, invert)` → a `<StatusBadge>`-compatible visual register.
 * `stable` is always `neutral` — direction-inversion is meaningless for "no
 * change" (compare `toneForOverallocated`'s `false` → `neutral`: the resting
 * state is never colored as an achievement OR a problem, just "normal").
 */
function toneClassFor(direction: TrendDirection, invert: boolean): 'positive' | 'danger' | 'neutral' {
  if (direction === 'stable') return 'neutral';
  const reads_as_improvement = invert ? direction === 'down' : direction === 'up';
  return reads_as_improvement ? 'positive' : 'danger';
}

/**
 * <TrendBadge>
 * =============================================================================
 * Phase 5.3 "UI/UX Modernization" design-system addition — the shared
 * **directional change** presentation primitive named in the spec ("Trend
 * Badge — Support: Up / Down / Stable"), and the small building block
 * `<ExecutiveKpiCard>`'s own `trend` slot is built on.
 *
 * Deliberately separates *direction* (an objective fact: the metric moved up,
 * down, or not at all) from *sentiment* (a judgment: is that good news?) —
 * the same separation `<StatusBadge>`'s `toneFor*` helpers draw between "what
 * the value IS" and "what tone that fact deserves". A rising approval rate
 * and a rising overallocation count are both "up", but they should never
 * render in the same color; `invert` is the one-bit signal that tells this
 * component which register a given metric's "up" belongs to, without forcing
 * every call site to pre-compute a tone of its own.
 * =============================================================================
 */
export function TrendBadge({ direction, label, invert = false }: TrendBadgeProps) {
  const tone = toneClassFor(direction, invert);

  return (
    <span className={`command-trend-badge command-trend-badge--${tone}`}>
      <span className="command-trend-badge__glyph" aria-hidden="true">
        {DIRECTION_GLYPHS[direction]}
      </span>
      <span className="command-trend-badge__sr-only">{DIRECTION_WORDS[direction]}: </span>
      <span className="command-trend-badge__label">{label}</span>
    </span>
  );
}

export default TrendBadge;
