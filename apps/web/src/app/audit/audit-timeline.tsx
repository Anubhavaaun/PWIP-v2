import { useEffect, useState } from 'react';
import { AuditLogEntry, useAudit } from './audit-context';

/**
 * AuditTimeline
 * =============================================================================
 * The **Audit Timeline Component** named in the Phase 0.5 spec — renders the
 * full recorded history for one specific entity, oldest first (matching
 * `AuditService.getEntityTimeline`'s ordering, so the list reads top-to-bottom
 * as "what happened, in order").
 *
 * Deliberately owns its *own* `useState`/`useEffect` loading/error/data
 * lifecycle rather than reading from any shared/cached state — see
 * `AuditContext`'s header comment for why a per-entity fetch-on-demand shape
 * is the correct one here (there is no single global "the" timeline to
 * cache). Re-fetches whenever the `(entityType, entityId)` pair changes —
 * e.g. a parent screen swapping which transfer's history is shown.
 *
 * Intentionally minimal presentation (a plain list of action / actor /
 * timestamp). Richer presentation — icons per action family, relative-time
 * formatting, metadata expansion/diffing — is exactly the kind of "future
 * governance, compliance, approvals" UI surface the spec names as this
 * foundation's purpose, and is explicitly out of scope for Phase 0.5 itself
 * (see the spec's RULES: "Do not implement business modules / dashboards").
 * =============================================================================
 */

export interface AuditTimelineProps {
  entityType: string;
  entityId: string;
}

/** Renders a single entry's actor as a readable label — falls back to "System" for actor-less (system-initiated) events, per the nullable-actor design documented on the `AuditLog` model. */
function describeActor(entry: AuditLogEntry): string {
  return entry.actorUsername ?? (entry.actorUserId ? `User ${entry.actorUserId}` : 'System');
}

export function AuditTimeline({ entityType, entityId }: AuditTimelineProps) {
  const { fetchEntityTimeline } = useAudit();
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load(): Promise<void> {
      setIsLoading(true);
      setError(null);

      try {
        const result = await fetchEntityTimeline(entityType, entityId);
        if (!cancelled) {
          setEntries(result);
        }
      } catch {
        if (!cancelled) {
          setError('Unable to load audit history for this item right now.');
          setEntries([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- async resolution fetch; state updates occur after `await`, not synchronously during render (mirrors AuthProvider/FeatureFlagProvider's documented Effect shape)
    void load();

    return () => {
      cancelled = true;
    };
  }, [entityType, entityId, fetchEntityTimeline]);

  if (isLoading) {
    return <p className="audit-timeline__status">Loading history…</p>;
  }

  if (error) {
    return <p className="audit-timeline__status audit-timeline__status--error">{error}</p>;
  }

  if (entries.length === 0) {
    return <p className="audit-timeline__status">No recorded history for this item yet.</p>;
  }

  return (
    <ul className="audit-timeline" aria-label={`Audit history for ${entityType} ${entityId}`}>
      {entries.map((entry) => (
        <li key={entry.id} className="audit-timeline__entry">
          <span className="audit-timeline__action">{entry.action}</span>
          <span className="audit-timeline__actor">{describeActor(entry)}</span>
          <time className="audit-timeline__timestamp" dateTime={entry.timestamp}>
            {new Date(entry.timestamp).toLocaleString()}
          </time>
        </li>
      ))}
    </ul>
  );
}
