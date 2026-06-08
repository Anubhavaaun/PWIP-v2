import { ReactNode } from 'react';
import { StatusBadge, StatusBadgeTone } from '../status-badge/status-badge';
import './alert-card.css';

export type AlertCardSeverity = 'info' | 'warning' | 'critical';

export interface AlertCardProps {
  /** The closed three-tier severity vocabulary the spec names verbatim. Deliberately a SUPERSET of `ExecutiveAlert`'s own two-tier `WARNING | CRITICAL` (see that type's backend header for why this phase's alerts collapse to exactly two — "needs attention now" vs. "be aware") — `info` exists here for the calmer, FYI-grade notices a presentation primitive this general will eventually be asked to render (a successful sync, a scheduled maintenance note) without forcing every caller into the executive-escalation register. */
  severity: AlertCardSeverity;
  /** Short, scannable headline — e.g. "Critical workforce pressure", "3 pools in shortage". Mirrors `ExecutiveAlert.title`'s "fixed-template, never freely generated" register. */
  title: string;
  /** One-sentence "show your work" explanation of why this alert fired — mirrors `ExecutiveAlert.description`'s same documented shape. */
  description?: string;
  /** Optional small trailing context line — e.g. a pool name/code, a timestamp. Renders in the SAME muted, small-print register `ExecutiveAlertsPage`'s `.ei-alert__meta` already establishes for "which pool is this about". */
  meta?: ReactNode;
}

const SEVERITY_TONES: Record<AlertCardSeverity, StatusBadgeTone> = {
  info: 'info',
  warning: 'warning',
  critical: 'danger',
};

const SEVERITY_LABELS: Record<AlertCardSeverity, string> = {
  info: 'Info',
  warning: 'Warning',
  critical: 'Critical',
};

/**
 * <AlertCard>
 * =============================================================================
 * Phase 5.3 "UI/UX Modernization" design-system addition — the shared
 * **escalation entry** presentation primitive named in the spec ("Alert Card
 * — Support: INFO / WARNING / CRITICAL").
 *
 * Generalizes the bespoke `.ei-alert`/`.ei-alert--critical`/`.ei-alert--warning`
 * card shape `ExecutiveAlertsPage`/`PortfolioReportPage` each hand-rolled in
 * their own page CSS (see `executive-intelligence-page.css`'s header: "Two
 * class families exist ONLY here... `.ei-alert*`") into ONE reusable
 * primitive any page can render an escalation feed from — closing exactly the
 * gap those headers flagged ("no `rp-*` analogue exists because no sibling
 * phase renders this"). Existing call sites keep working untouched; new ones,
 * and any future redesign of those two pages, now have a shared shape to draw
 * from instead of a third hand-rolled copy.
 *
 * Severity reads through TWO independent channels — a left accent bar (color)
 * and a `<StatusBadge>` (color + text) — the same "redundant encoding" instinct
 * `<HealthIndicator>`'s dot-plus-meter pairing applies, so the signal survives
 * for reviewers who can't rely on color alone.
 * =============================================================================
 */
export function AlertCard({ severity, title, description, meta }: AlertCardProps) {
  return (
    <div className={`command-alert-card command-alert-card--${severity}`} role="group" aria-label={`${SEVERITY_LABELS[severity]} alert: ${title}`}>
      <div className="command-alert-card__heading">
        <h3 className="command-alert-card__title">{title}</h3>
        <StatusBadge label={SEVERITY_LABELS[severity]} tone={SEVERITY_TONES[severity]} />
      </div>
      {description && <p className="command-alert-card__description">{description}</p>}
      {meta && <p className="command-alert-card__meta">{meta}</p>}
    </div>
  );
}

export default AlertCard;
