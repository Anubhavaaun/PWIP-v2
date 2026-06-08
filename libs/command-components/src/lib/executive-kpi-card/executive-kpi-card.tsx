import { ReactNode } from 'react';
import { StatusBadge, StatusBadgeTone } from '../status-badge/status-badge';
import { TrendBadge, TrendDirection } from '../trend-badge/trend-badge';
import './executive-kpi-card.css';

export interface ExecutiveKpiCardTrend {
  direction: TrendDirection;
  /** Pre-formatted change figure — see `<TrendBadge>`'s `label` for the same "caller formats" contract. */
  label: string;
  /** See `<TrendBadge>`'s `invert` — flips the up/down → good/bad mapping for inverse metrics (a rising shortage count is bad news). */
  invert?: boolean;
}

export interface ExecutiveKpiCardProps {
  /** The metric's name — same role as `<SummaryCard>`'s `label`. */
  label: string;
  /** The headline figure — pre-formatted by the caller, the SAME "never guess at formatting rules across wildly different metrics" contract `<SummaryCard>`'s `value` documents (see that component's header for the full rationale this restates verbatim one card up the hierarchy). */
  primaryValue: string | number;
  /** An optional second figure rendered alongside the primary one, smaller and muted — e.g. a denominator ("of 240"), a companion metric ("· 4 critical"), or a qualifier ("· 6 SBGs"). What `<SummaryCard>`'s `description` does in prose, this does as a number — the spec's named "Secondary metric" slot. */
  secondaryValue?: string | number;
  /** Optional supporting context beneath the figures — same role as `<SummaryCard>`'s `description`. */
  description?: string;
  /** Optional directional-change indicator — see `<TrendBadge>`. */
  trend?: ExecutiveKpiCardTrend;
  /** Optional status accent — colors the card's leading edge AND renders a small `<StatusBadge>`, the spec's named "Status tone" slot. Omit for purely neutral headline metrics that carry no "how worried should I be" signal of their own (e.g. a plain headcount). */
  tone?: StatusBadgeTone;
  /** Optional label for the `tone` badge — e.g. "Critical", "Balanced", "On Track". Required to render the badge; a `tone` with no `toneLabel` still colors the card's accent edge but renders no badge (a card can carry a SUBTLE status color without a loud badge competing with its headline figure). */
  toneLabel?: string;
  /** Optional small leading glyph/icon — same purely-decorative role as `<SummaryCard>`'s `icon`. */
  icon?: ReactNode;
}

/**
 * <ExecutiveKpiCard>
 * =============================================================================
 * Phase 5.3 "UI/UX Modernization" design-system addition — the shared
 * **executive headline metric** presentation primitive named in the spec
 * ("Executive KPI Card — Support: Primary metric / Secondary metric / Trend
 * indicator / Status tone").
 *
 * `<SummaryCard>`'s header already frames it as "what an intelligence
 * platform's at-a-glance metric tiles are built from" — this is that same
 * primitive's EXECUTIVE register: bigger type, room for a companion figure,
 * a directional read, and a status accent, all at once. Where `<SummaryCard>`
 * stays deliberately spare (one figure, one description, an optional nav
 * affordance — see its header's "one component, one visual language, two
 * roles" framing), this card is built for the front-of-dashboard "headline
 * the organization's position" moment the spec's Hero/KPI-grid section calls
 * for — composing `<TrendBadge>` and `<StatusBadge>` rather than re-deriving
 * either. `<SummaryCard>` remains the right choice for plain metric tiles and
 * navigation tiles alike; reach for THIS one when a figure needs a trend, a
 * companion number, or a status read riding along with it.
 * =============================================================================
 */
export function ExecutiveKpiCard({
  label,
  primaryValue,
  secondaryValue,
  description,
  trend,
  tone,
  toneLabel,
  icon,
}: ExecutiveKpiCardProps) {
  return (
    <div className={tone ? `command-kpi-card command-kpi-card--${tone}` : 'command-kpi-card'}>
      <div className="command-kpi-card__heading">
        {icon && (
          <span className="command-kpi-card__icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <span className="command-kpi-card__label">{label}</span>
        {tone && toneLabel && (
          <span className="command-kpi-card__tone-badge">
            <StatusBadge label={toneLabel} tone={tone} />
          </span>
        )}
      </div>

      <div className="command-kpi-card__figures">
        <span className="command-kpi-card__primary">{primaryValue}</span>
        {secondaryValue !== undefined && <span className="command-kpi-card__secondary">{secondaryValue}</span>}
      </div>

      {(description || trend) && (
        <div className="command-kpi-card__footer">
          {trend && <TrendBadge direction={trend.direction} label={trend.label} invert={trend.invert} />}
          {description && <span className="command-kpi-card__description">{description}</span>}
        </div>
      )}
    </div>
  );
}

export default ExecutiveKpiCard;
