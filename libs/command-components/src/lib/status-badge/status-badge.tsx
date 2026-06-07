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

export default StatusBadge;
