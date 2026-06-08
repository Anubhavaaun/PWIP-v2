import './status-badge.css';

export type StatusBadgeTone = 'neutral' | 'positive' | 'warning' | 'danger' | 'info';

export interface StatusBadgeProps {
  /** The label rendered inside the badge — e.g. "Active", "Overallocated", "Shared Pool", a project status string straight from the API. */
  label: string;
  /** Visual emphasis — see `toneFor*` helpers below for the mappings this phase's pages use, so the same fact (e.g. "overallocated") always reads with the same tone everywhere it appears. */
  tone?: StatusBadgeTone;
}

/**
 * <StatusBadge>
 * =============================================================================
 * The shared **status/flag** presentation primitive — a small, colored label
 * for the boolean and enum-ish facts the Organization Query pages surface
 * constantly: `isActive`/`isSharedPool`/`overallocated` flags, `Project.status`
 * strings, and similar.
 *
 * Deliberately just renders a `(label, tone)` pair rather than encoding any
 * domain meaning itself — the *meaning* (e.g. "overallocated is a `danger`,
 * `isActive: false` is `neutral`, `status: 'ACTIVE'` is `positive`") belongs
 * to each page, via the small `toneFor*` helpers exported alongside it. This
 * keeps the badge itself trivially reusable for facts this phase hasn't even
 * anticipated yet, while still giving every page a single, consistent
 * vocabulary of tones to draw from.
 * =============================================================================
 */
export function StatusBadge({ label, tone = 'neutral' }: StatusBadgeProps) {
  return <span className={`command-status-badge command-status-badge--${tone}`}>{label}</span>;
}

/** Shared `isActive` → tone mapping — `true` reads as `positive` ("currently active"), `false` as `neutral` (inactive is a normal lifecycle state, not a problem; compare `overallocated`, which genuinely IS a problem and gets `danger`). */
export function toneForActive(isActive: boolean): StatusBadgeTone {
  return isActive ? 'positive' : 'neutral';
}

/** Shared `overallocated` → tone mapping — `true` is the one boolean flag in this phase's data that represents an actual problem worth flagging in `danger` red; `false` is simply the normal, healthy state (`neutral`, not `positive` — "not overallocated" isn't an achievement to celebrate, it's the default). */
export function toneForOverallocated(overallocated: boolean): StatusBadgeTone {
  return overallocated ? 'danger' : 'neutral';
}

/**
 * Shared `Project.status` → tone mapping. The status catalogue is a free-form
 * string on the backend (see `organizational-backbone.prisma`'s `Project.status:
 * String`), not an enum — so this mapping is deliberately a best-effort,
 * case-insensitive lookup over the values the Phase 1 seed data actually uses,
 * with a safe `info` fallback for anything else. New status values introduced
 * later simply render in the neutral-ish `info` tone until this map is extended
 * — they are never hidden or mis-rendered.
 */
const PROJECT_STATUS_TONES: Record<string, StatusBadgeTone> = {
  ACTIVE: 'positive',
  DRAFT: 'neutral',
  ON_HOLD: 'warning',
  COMPLETED: 'info',
  CANCELLED: 'danger',
};

export function toneForProjectStatus(status: string): StatusBadgeTone {
  return PROJECT_STATUS_TONES[status.toUpperCase()] ?? 'info';
}

/**
 * Shared `ProjectMilestone.status` → tone mapping — Phase 2.5 addition,
 * following `toneForProjectStatus`'s exact "best-effort lookup over the
 * service-owned vocabulary, safe `info` fallback" shape (see
 * `MILESTONE_STATUS_VOCABULARY` in `ProjectMilestoneService` for the five
 * spellings this maps). `DELAYED` reads as `warning` — distinct from both the
 * terminal-success `COMPLETED` (`positive`) and the terminal-abandonment
 * `CANCELLED` (`danger`) — exactly the three-way distinction a schedule-aware
 * reviewer needs to make at a glance: "done", "still moving but late", "given
 * up on".
 */
const MILESTONE_STATUS_TONES: Record<string, StatusBadgeTone> = {
  PLANNED: 'neutral',
  IN_PROGRESS: 'info',
  COMPLETED: 'positive',
  DELAYED: 'warning',
  CANCELLED: 'danger',
};

export function toneForMilestoneStatus(status: string): StatusBadgeTone {
  return MILESTONE_STATUS_TONES[status.toUpperCase()] ?? 'info';
}

/**
 * Shared `ProjectScheduleMetric.classification` → tone mapping — Phase 2.5
 * addition, mirroring the same lookup shape for the four-band
 * `ScheduleStressClassification` vocabulary `CalculatedMetricsService` owns
 * (`ON_TRACK | LOW_RISK | MEDIUM_RISK | HIGH_RISK` — see
 * `SCHEDULE_STRESS_CLASSIFICATION_THRESHOLDS`'s header for the bands these
 * names bucket a score into). Tones escalate in lock-step with the bands
 * themselves — `positive → info → warning → danger` — so the badge's color
 * reads as exactly the same "how worried should I be" signal the
 * classification was computed to express, never a re-interpretation of it.
 */
const SCHEDULE_STRESS_CLASSIFICATION_TONES: Record<string, StatusBadgeTone> = {
  ON_TRACK: 'positive',
  LOW_RISK: 'info',
  MEDIUM_RISK: 'warning',
  HIGH_RISK: 'danger',
};

export function toneForScheduleStressClassification(classification: string): StatusBadgeTone {
  return SCHEDULE_STRESS_CLASSIFICATION_TONES[classification.toUpperCase()] ?? 'neutral';
}

/**
 * Shared `TransferRequest.status` → tone mapping — Phase 3.2 addition,
 * following `toneForProjectStatus`'s exact "best-effort lookup over the
 * service/workflow-owned vocabulary, safe `info` fallback" shape (the status
 * catalogue here is likewise a free-form `String` column in the schema —
 * see `transfer-recommendation.prisma` — whose closed five-value vocabulary
 * is owned by `WORKFLOW_DEFINITIONS.TransferRequest`, not the schema itself;
 * see `WorkflowService`'s header). The five tones read as a lifecycle
 * narrative at a glance: `DRAFT` (`neutral` — not yet in motion, like
 * `toneForProjectStatus`'s `DRAFT`), `SUBMITTED` (`info` — awaiting a
 * decision, the same "in progress, nothing to worry about yet" register
 * `toneForMilestoneStatus` gives `IN_PROGRESS`), `APPROVED` (`positive` —
 * the successful terminal state), `REJECTED` (`danger` — the negative
 * terminal decision a reviewer should notice immediately), `CANCELLED`
 * (`warning` — distinct from `REJECTED`'s "someone said no": withdrawn
 * before a decision was reached, worth a second glance but not alarming —
 * the same three-way "done / still moving / given up on" distinction
 * `toneForMilestoneStatus` draws between `COMPLETED`/`DELAYED`/`CANCELLED`,
 * applied to this domain's own terminal-state trio).
 */
const TRANSFER_STATUS_TONES: Record<string, StatusBadgeTone> = {
  DRAFT: 'neutral',
  SUBMITTED: 'info',
  APPROVED: 'positive',
  REJECTED: 'danger',
  CANCELLED: 'warning',
};

export function toneForTransferStatus(status: string): StatusBadgeTone {
  return TRANSFER_STATUS_TONES[status.toUpperCase()] ?? 'info';
}

/**
 * Shared `ResourceGapStatus` → tone mapping — Phase 4.1 "Resource Gap Engine
 * Foundation" addition, following `toneForScheduleStressClassification`'s
 * exact "closed, SERVICE-derived four-value vocabulary, no schema column to
 * look up — every tone keyed verbatim, safe fallback for completeness only"
 * shape (see `ResourceGapService.classifyResourceGapStatus`'s header for the
 * full threshold-derivation rationale this tone scale narrates at a glance).
 *
 * The four tones read as a single "how worried should I be" gradient, the
 * same register `toneForScheduleStressClassification` draws between
 * `ON_TRACK`/`LOW_RISK`/`MEDIUM_RISK`/`HIGH_RISK` — generalized here from
 * "schedule risk" to "staffing balance": `BALANCED` (`positive` — supply and
 * demand within the documented ±25% band, nothing to act on), `SURPLUS`
 * (`info` — more capacity than currently engaged; worth knowing, not a
 * problem), `SHORTAGE` (`warning` — demand exceeds supply beyond the lower
 * band edge; worth a second glance), `CRITICAL_SHORTAGE` (`danger` — beyond
 * the -25% boundary, the most severe gap this engine can classify; a reviewer
 * should notice immediately — exactly the urgency `HIGH_RISK` signals one
 * domain over).
 */
const RESOURCE_GAP_STATUS_TONES: Record<string, StatusBadgeTone> = {
  BALANCED: 'positive',
  SURPLUS: 'info',
  SHORTAGE: 'warning',
  CRITICAL_SHORTAGE: 'danger',
};

export function toneForResourceGapStatus(status: string): StatusBadgeTone {
  return RESOURCE_GAP_STATUS_TONES[status.toUpperCase()] ?? 'neutral';
}

/**
 * Shared `WorkforcePressureLevel` → tone mapping — Phase 4.2 "Resource
 * Planning Intelligence" addition, following `toneForResourceGapStatus`'s
 * exact "closed, SERVICE-derived four-value vocabulary, no schema column to
 * look up — every tone keyed verbatim, safe fallback for completeness only"
 * shape one phase up (see `ResourcePlanningService.classifyWorkforcePressure`'s
 * header for the full threshold-derivation rationale this tone scale narrates
 * at a glance).
 *
 * The four tones read as the SAME "how worried should I be" gradient
 * `toneForResourceGapStatus`/`toneForScheduleStressClassification` both draw —
 * generalized here from "staffing balance" to "planning attention demanded":
 * `LOW_PRESSURE` (`positive` — balanced or in surplus, nothing to act on),
 * `MEDIUM_PRESSURE` (`info` — a mild, real gap worth tracking, not yet
 * worth escalating), `HIGH_PRESSURE` (`warning` — a significant gap close to
 * the critical threshold; worth active planning attention now), `CRITICAL_
 * PRESSURE` (`danger` — BY CONSTRUCTION the same condition `CRITICAL_SHORTAGE`
 * escalates on; see that classifier's header for the documented equivalence —
 * the one band where this tone and `toneForResourceGapStatus('CRITICAL_
 * SHORTAGE')` necessarily agree).
 */
const WORKFORCE_PRESSURE_TONES: Record<string, StatusBadgeTone> = {
  LOW_PRESSURE: 'positive',
  MEDIUM_PRESSURE: 'info',
  HIGH_PRESSURE: 'warning',
  CRITICAL_PRESSURE: 'danger',
};

export function toneForWorkforcePressure(pressure: string): StatusBadgeTone {
  return WORKFORCE_PRESSURE_TONES[pressure.toUpperCase()] ?? 'neutral';
}

/**
 * Shared `PlanningFocusRiskLevel` → tone mapping — Phase 4.2 "Resource
 * Planning Intelligence" addition, the SAME "closed, SERVICE-derived
 * vocabulary" shape `toneForWorkforcePressure` restates immediately above,
 * narrowed here to the THREE escalating tiers `PlanningFocusRiskReport`
 * surfaces (see `ResourcePlanningService.classifyPlanningFocusRisk`'s header
 * for why this report carries no "no risk" band to map a tone for — every row
 * it returns already has a real shortfall, by the report's own membership
 * rule). `WATCH` (`info` — a real gap, worth tracking on a planning horizon),
 * `ELEVATED` (`warning` — a substantial fraction of demand currently
 * uncovered; active planning attention warranted), `SEVERE` (`danger` — the
 * majority of this pool's planning-focus demand is currently uncovered, the
 * most severe band this scale has).
 */
const PLANNING_FOCUS_RISK_TONES: Record<string, StatusBadgeTone> = {
  WATCH: 'info',
  ELEVATED: 'warning',
  SEVERE: 'danger',
};

export function toneForPlanningFocusRisk(riskClassification: string): StatusBadgeTone {
  return PLANNING_FOCUS_RISK_TONES[riskClassification.toUpperCase()] ?? 'neutral';
}

export default StatusBadge;
