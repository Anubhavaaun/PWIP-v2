import { CHART_TONE_COLORS, CHART_TONE_BACKGROUNDS } from '../charts/chart-color-tokens';
import './health-gauge.css';

export type HealthGaugeLevel = 'healthy' | 'watch' | 'risk' | 'critical';

export interface HealthGaugeProps {
  /** The closed four-tier "how worried should I be" vocabulary — restated, byte-for-byte, from `<HealthIndicator>`'s own identical `HealthLevel` (see that component's header for the full "one canonical, domain-agnostic vocabulary" rationale this generalizes one visual register further, from a meter to a dial). Drives both the needle position and the active-segment legend entry. */
  level: HealthGaugeLevel;
  /** Optional `0–100` precision score — when present, the needle is positioned at its EXACT angle along the dial rather than the active level's segment midpoint (e.g. a `scheduleStressScore` of `82` points further into the "Critical" band than a `91`, and this lets the dial show that difference). Omit when the underlying domain has no continuous score, only the closed classification — the needle then rests at the active level's segment center, an honest "this is the verdict, not a precise reading" representation. */
  score?: number;
  /** Override the displayed verdict word — defaults to the level's own label (`"Healthy"`, `"Watch"`, `"At Risk"`, `"Critical"`). Mirrors `<HealthIndicator>`'s identical `label` escape hatch for domain-specific vocabulary (e.g. `"Stable"`, `"High Pressure"`). */
  label?: string;
  /** Optional short supporting context rendered beneath the dial — e.g. "Schedule stress score: 82 of 100", "3 of 12 pools in critical pressure". */
  description?: string;
}

const LEVELS: readonly HealthGaugeLevel[] = ['healthy', 'watch', 'risk', 'critical'];

const LEVEL_LABELS: Record<HealthGaugeLevel, string> = {
  healthy: 'Healthy',
  watch: 'Watch',
  risk: 'At Risk',
  critical: 'Critical',
};

/** `HealthGaugeLevel` → `ChartTone` — the SAME escalating `positive → info → warning → danger` gradient `<StatusBadge>`'s `toneFor*` helpers and `<HealthIndicator>`'s CSS both encode, restated here so the dial's segment colors are drawn from the identical shared palette every other Phase 6.0 chart uses (see `chart-color-tokens.ts`'s header — "the SAME color means the SAME thing everywhere"). */
const LEVEL_TONES = {
  healthy: 'positive',
  watch: 'info',
  risk: 'warning',
  critical: 'danger',
} as const;

const SEGMENT_SPAN_DEGREES = 180 / LEVELS.length;

const VIEW_WIDTH = 200;
const VIEW_HEIGHT = 116;
const CENTER_X = VIEW_WIDTH / 2;
const CENTER_Y = 104;
const DIAL_RADIUS = 80;
const DIAL_STROKE = 18;
const NEEDLE_LENGTH = 64;

/** Standard polar→Cartesian conversion for a semicircle whose 0°/180° baseline runs left-to-right through the center, opening upward — `y` is negated because SVG's coordinate origin is top-left (increasing `y` = downward), the one inversion every angle below accounts for. */
function polarToPoint(angleDegrees: number, radius: number): { x: number; y: number } {
  const radians = (angleDegrees * Math.PI) / 180;
  return { x: CENTER_X + radius * Math.cos(radians), y: CENTER_Y - radius * Math.sin(radians) };
}

/** Describes one ≤180° arc segment as an SVG path `d` string, traced clockwise (the visual direction every one of this dial's four equal segments shares, left tier to right tier — see this function's only two call patterns below: always `startAngle > endAngle`, so `sweepFlag` is fixed at `1`). */
function describeArc(startAngle: number, endAngle: number, radius: number): string {
  const start = polarToPoint(startAngle, radius);
  const end = polarToPoint(endAngle, radius);
  const largeArcFlag = Math.abs(startAngle - endAngle) > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x} ${end.y}`;
}

/** The needle's resting angle for a given level — the MIDPOINT of that level's equal segment, read left (180°, healthiest) to right (0°, most critical), mirroring `<HealthIndicator>`'s "more lit segments = more severe" escalating order in dial form. */
function levelMidpointAngle(level: HealthGaugeLevel): number {
  const index = LEVELS.indexOf(level);
  return 180 - (index + 0.5) * SEGMENT_SPAN_DEGREES;
}

/** When a precise `score` (`0–100`) is supplied, the needle reads that score directly across the FULL dial span — `0` rests at the rightmost ("most critical") extreme and `100` at the leftmost ("healthiest"), the same "higher is better" sense `averageUtilizationPercent`/`approvalRate` figures already carry elsewhere in this product. Clamped so an out-of-range input never points the needle off the dial. */
function scoreAngle(score: number): number {
  const clamped = Math.min(100, Math.max(0, score));
  return clamped * 1.8;
}

/**
 * <HealthGauge>
 * =============================================================================
 * Phase 6.0 "Analytics Visualization Layer" chart wrapper — the spec's
 * **HealthGauge** ("Support: Healthy, Watch, Risk, Critical. Use for: Schedule
 * stress, Workforce pressure, Executive health scores").
 *
 * GENUINE ARCHITECTURAL EXCEPTION to "Preferred chart library: Recharts" —
 * documented here, as the spec's own escape hatch names ("Alternative only if
 * architectural conflict exists"): Recharts has no gauge/dial primitive, and
 * a needle-over-banded-arc shape is not expressible through its `<Pie>`/
 * `<RadialBar>` geometry without abusing those components far past their
 * intended shape (custom shape callbacks fighting the library's own layout,
 * for a result that is simpler, smaller, and more correct as four `<path>`
 * arcs and one `<line>`). This is the ONE chart wrapper in the family that
 * renders a small, self-contained inline SVG instead — colors still drawn
 * exclusively from `chart-color-tokens.ts`'s `var(--command-color-*)` strings,
 * so "dark-mode readiness" and the shared palette both hold exactly as they
 * do for every Recharts-backed sibling. Nothing here is a new visual
 * language: it is `<HealthIndicator>`'s identical four-tier vocabulary and
 * escalating tone gradient, redrawn as a dial because the spec explicitly
 * asks for "Visual representation" of health in THIS family, distinct from
 * that meter's row shape.
 *
 * Always renders all four bands — even when only one tier is "active" — so a
 * reviewer sees not just "where we are" but "how far from healthy, and how
 * far from critical" in one glance, the same "show your work" transparency
 * `<HealthIndicator>`'s severity meter and `PoolResourceGap.gap`'s signed
 * figures both already practice.
 * =============================================================================
 */
export function HealthGauge({ level, score, label, description }: HealthGaugeProps) {
  const displayLabel = label ?? LEVEL_LABELS[level];
  const needleAngle = score !== undefined ? scoreAngle(score) : levelMidpointAngle(level);

  return (
    <div className="command-health-gauge">
      <svg
        className="command-health-gauge__dial"
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        role="img"
        aria-label={`Health gauge: ${displayLabel}${score !== undefined ? `, score ${score} of 100` : ''}`}
      >
        {LEVELS.map((tier, index) => {
          const startAngle = 180 - index * SEGMENT_SPAN_DEGREES;
          const endAngle = 180 - (index + 1) * SEGMENT_SPAN_DEGREES;
          const isActive = tier === level;
          const tone = LEVEL_TONES[tier];
          return (
            <path
              key={tier}
              d={describeArc(startAngle, endAngle, DIAL_RADIUS)}
              fill="none"
              stroke={isActive ? CHART_TONE_COLORS[tone] : CHART_TONE_BACKGROUNDS[tone]}
              strokeWidth={DIAL_STROKE}
              strokeLinecap="butt"
            />
          );
        })}
        <line
          className="command-health-gauge__needle"
          x1={CENTER_X}
          y1={CENTER_Y}
          x2={polarToPoint(needleAngle, NEEDLE_LENGTH).x}
          y2={polarToPoint(needleAngle, NEEDLE_LENGTH).y}
          stroke="var(--command-color-text, #1f2933)"
          strokeWidth={3}
          strokeLinecap="round"
          style={{ transformOrigin: `${CENTER_X}px ${CENTER_Y}px` }}
        />
        <circle cx={CENTER_X} cy={CENTER_Y} r={5} fill="var(--command-color-text, #1f2933)" />
      </svg>
      <div className="command-health-gauge__readout">
        <span className="command-health-gauge__label">{displayLabel}</span>
        {score !== undefined && <span className="command-health-gauge__score">{score} of 100</span>}
      </div>
      {description && <p className="command-health-gauge__description">{description}</p>}
      <ul className="command-health-gauge__legend">
        {LEVELS.map((tier) => (
          <li
            key={tier}
            className={tier === level ? 'command-health-gauge__legend-item command-health-gauge__legend-item--active' : 'command-health-gauge__legend-item'}
          >
            <span className="command-health-gauge__legend-swatch" aria-hidden="true" style={{ background: CHART_TONE_COLORS[LEVEL_TONES[tier]] }} />
            {LEVEL_LABELS[tier]}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default HealthGauge;
