import { ReactNode } from 'react';
import './summary-card.css';

export interface SummaryCardProps {
  /** The metric's name — e.g. "Total Employees", "Average Utilization". */
  label: string;
  /** The headline figure — pre-formatted by the caller (e.g. `"128"`, `"73.5%"`, `"₹1.5Cr"`) so this component never has to guess at number/percentage/currency formatting rules across the very different metrics it's asked to display. */
  value: string | number;
  /** Optional short supporting context shown beneath the value — e.g. "across 6 SBGs", "12 active projects". */
  description?: string;
  /** Optional small leading glyph/icon — purely decorative; hidden from assistive tech via `aria-hidden`. */
  icon?: ReactNode;
  /** Optional click target — when provided, the whole card becomes a `<button>` (e.g. the dashboard's "quick navigation tiles", which are summary cards that double as nav links). Omit for purely informational cards. */
  onClick?: () => void;
}

/**
 * <SummaryCard>
 * =============================================================================
 * The shared **at-a-glance metric** presentation primitive — what the
 * Dashboard Home's "organization summary cards / pool utilization summary /
 * employee utilization summary" sections (per the Phase 1.4 spec) are built
 * from, and reusable wherever else this platform needs to headline a single
 * number with a label (which, for an "intelligence platform," is often).
 *
 * Deliberately takes a pre-formatted `value` rather than a raw number +
 * format options: the metrics this phase surfaces span wildly different
 * shapes (plain counts, percentages already rounded to the Phase 1.3 service
 * layer's 2-decimal convention, currency-scaled project values, ...) and
 * baking a one-size-fits-all formatter in here would either under-serve some
 * of them or grow into something more complex than the component itself.
 * Formatting stays a per-page concern; presentation stays here.
 *
 * `onClick` doubles this same primitive as a "quick navigation tile" — the
 * spec lists both "summary cards" and "quick navigation tiles" as Dashboard
 * Home elements, and the only real difference between them is "does this
 * thing navigate when you click it." One component, one visual language,
 * two roles — exactly the kind of duplication a shared primitive should
 * absorb rather than multiply.
 * =============================================================================
 */
export function SummaryCard({ label, value, description, icon, onClick }: SummaryCardProps) {
  const content = (
    <>
      {icon && (
        <span className="command-summary-card__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="command-summary-card__label">{label}</span>
      <span className="command-summary-card__value">{value}</span>
      {description && <span className="command-summary-card__description">{description}</span>}
    </>
  );

  if (onClick) {
    return (
      <button type="button" className="command-summary-card command-summary-card--interactive" onClick={onClick}>
        {content}
      </button>
    );
  }

  return <div className="command-summary-card">{content}</div>;
}

export default SummaryCard;
