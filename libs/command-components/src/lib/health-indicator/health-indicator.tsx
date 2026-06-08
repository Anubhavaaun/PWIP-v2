import './health-indicator.css';

export type HealthLevel = 'healthy' | 'watch' | 'risk' | 'critical';

export interface HealthIndicatorProps {
  /** The closed four-tier "how worried should I be" vocabulary the spec names verbatim — the SAME escalating register `toneForResourceGapStatus`/`toneForWorkforcePressure`/`toneForScheduleStressClassification` each generalize to their own domain (see `<StatusBadge>`'s header for the shared gradient those helpers all draw). This component is the domain-agnostic top of that gradient: whatever a page's own classification is, it ultimately answers "healthy, worth watching, at risk, or critical" — and THIS is what renders that answer with a real visual, not just a colored word. */
  level: HealthLevel;
  /** Override the displayed word — defaults to the level's own label (`"Healthy"`, `"Watch"`, `"At Risk"`, `"Critical"`). Pass a domain-specific label (e.g. `"Balanced"`, `"High Pressure"`) when the underlying classification has its own established vocabulary the reviewer already recognizes — the indicator's SHAPE stays constant; only the word changes. */
  label?: string;
  /** Optional short supporting context — e.g. "3 of 12 pools", "within the documented ±25% band". */
  description?: string;
}

const LEVEL_LABELS: Record<HealthLevel, string> = {
  healthy: 'Healthy',
  watch: 'Watch',
  risk: 'At Risk',
  critical: 'Critical',
};

/** How many of the four meter segments light up — a strictly escalating count, so "more lit segments" always means "more severe" regardless of which word labels it. */
const LEVEL_SEVERITY: Record<HealthLevel, number> = {
  healthy: 1,
  watch: 2,
  risk: 3,
  critical: 4,
};

const METER_SEGMENTS = [0, 1, 2, 3];

/**
 * <HealthIndicator>
 * =============================================================================
 * Phase 5.3 "UI/UX Modernization" design-system addition — the shared
 * **at-a-glance health** presentation primitive named in the spec ("Health
 * Indicator — Support: Healthy / Watch / Risk / Critical. Visual
 * representation required").
 *
 * Generalizes the SAME four-tier "how worried should I be" gradient every
 * `toneFor*` classification helper in `<StatusBadge>` already encodes
 * (`toneForResourceGapStatus`, `toneForWorkforcePressure`,
 * `toneForScheduleStressClassification`, `toneForPlanningFocusRisk`) into one
 * canonical, domain-agnostic vocabulary — `healthy → watch → risk → critical`
 * — so a reviewer scanning across Resource Gap, Workforce Pressure, Schedule
 * Stress, and Organization Health all in one session reads the identical
 * SHAPE for "this needs attention", even where the underlying domain spells
 * its own classification differently (`label` lets the page keep that
 * domain-specific word front and center; the indicator's visual stays
 * constant underneath it).
 *
 * Renders BOTH a colored status dot AND a four-segment severity meter — two
 * independent visual encodings of the identical fact (color AND position/
 * count), so the signal survives for color-blind reviewers and reads at a
 * glance even before the label registers. This is the literal "Visual
 * representation required" the spec calls out, not a re-skinned `<StatusBadge>`.
 * =============================================================================
 */
export function HealthIndicator({ level, label, description }: HealthIndicatorProps) {
  const severity = LEVEL_SEVERITY[level];
  const displayLabel = label ?? LEVEL_LABELS[level];

  return (
    <div className={`command-health-indicator command-health-indicator--${level}`}>
      <span className="command-health-indicator__dot" aria-hidden="true" />
      <div className="command-health-indicator__body">
        <div className="command-health-indicator__heading">
          <span className="command-health-indicator__label">{displayLabel}</span>
          <span className="command-health-indicator__sr-only">
            — {severity} of {METER_SEGMENTS.length} on the health-severity scale
          </span>
        </div>
        <div className="command-health-indicator__meter" role="img" aria-label={`Health: ${displayLabel}`}>
          {METER_SEGMENTS.map((index) => (
            <span
              key={index}
              aria-hidden="true"
              className={
                index < severity
                  ? 'command-health-indicator__segment command-health-indicator__segment--filled'
                  : 'command-health-indicator__segment'
              }
            />
          ))}
        </div>
        {description && <span className="command-health-indicator__description">{description}</span>}
      </div>
    </div>
  );
}

export default HealthIndicator;
