import { StatusBadge, StatusBadgeTone } from '../status-badge/status-badge';
import './insight-card.css';

export type InsightSeverity = 'positive' | 'info' | 'warning' | 'critical';

export interface InsightCardProps {
  /** A short, scannable headline naming the pattern observed — e.g. "Three pools approaching critical pressure", "Transfer approval times trending down". Phrased as an OBSERVATION (a noun phrase describing what's true), not an instruction — `recommendation` is where any "what to do about it" belongs. */
  title: string;
  /** The one-or-two sentence "show your work" explanation — what was observed, and why it matters. Mirrors the same "never assert without explaining" register every `*-page.tsx` header in this codebase documents for its own `__note`/`__description` copy. */
  description: string;
  /** How urgently this observation deserves attention — the SAME four-tier register `<HealthIndicator>` generalizes, narrowed here to the three a free-form insight can actually carry plus `positive` (an insight can also be GOOD news worth celebrating — "utilization stabilized within target band" — which `<HealthIndicator>`'s four-tier "how worried" scale has no slot for; `positive` is this card's one addition to that vocabulary). Defaults to `info` — the calmest "worth knowing" register — for insights that are simply observations, neither alarming nor congratulatory. */
  severity?: InsightSeverity;
  /** Optional suggested next step — rendered in its own visually distinct slot, never blended into `description`, so a reviewer can tell "what I'm seeing" from "what I should do about it" at a glance. Mirrors the spec's explicit "Recommendation" field — the one thing that turns an observation into something actionable. */
  recommendation?: string;
}

const SEVERITY_TONES: Record<InsightSeverity, StatusBadgeTone> = {
  positive: 'positive',
  info: 'info',
  warning: 'warning',
  critical: 'danger',
};

const SEVERITY_LABELS: Record<InsightSeverity, string> = {
  positive: 'Positive',
  info: 'Insight',
  warning: 'Worth Watching',
  critical: 'Needs Attention',
};

/**
 * <InsightCard>
 * =============================================================================
 * Phase 5.3 "UI/UX Modernization" design-system addition — the shared
 * **narrative observation** presentation primitive named in the spec
 * ("Insight Card — Support: Title / Description / Severity / Recommendation").
 *
 * Distinct from `<AlertCard>` by REGISTER, not just severity range: an alert
 * is "something crossed a threshold, go look" (terse, escalation-shaped, the
 * `ExecutiveAlert` vocabulary this product already computes); an insight is
 * "here's a pattern worth knowing about, and here's what we'd suggest" — a
 * fuller narrative with room for an explicit next step. Same family of
 * presentation primitive (severity-toned, card-shaped, `<StatusBadge>`-keyed
 * — the same visual vocabulary `<AlertCard>` and `<HealthIndicator>` both
 * draw from), different JOB: this one is built to host the kind of
 * "executive narrative" copy a polished dashboard's hero/insight rail wants,
 * where a raw alert feed would read as too clipped.
 *
 * `recommendation`, when present, renders in a visually distinct sub-block
 * with its own small label — so "what we observed" and "what we'd do about
 * it" never blur into one paragraph a reviewer has to parse apart themselves.
 * =============================================================================
 */
export function InsightCard({ title, description, severity = 'info', recommendation }: InsightCardProps) {
  return (
    <article className={`command-insight-card command-insight-card--${severity}`}>
      <div className="command-insight-card__heading">
        <h3 className="command-insight-card__title">{title}</h3>
        <StatusBadge label={SEVERITY_LABELS[severity]} tone={SEVERITY_TONES[severity]} />
      </div>
      <p className="command-insight-card__description">{description}</p>
      {recommendation && (
        <div className="command-insight-card__recommendation">
          <span className="command-insight-card__recommendation-label">Recommended</span>
          <p className="command-insight-card__recommendation-text">{recommendation}</p>
        </div>
      )}
    </article>
  );
}

export default InsightCard;
