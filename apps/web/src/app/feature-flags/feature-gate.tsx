import { ReactElement } from 'react';
import { useFeatureFlag } from './feature-flag-context';

export interface FeatureGateProps {
  /** The stable feature flag code to gate on — e.g. `"employee-intelligence"`. Mirrors `@RequireFeatureFlag(code)` on the matching backend route. */
  flag: string;
  /** Rendered when the flag resolves as enabled for the current user. */
  children: ReactElement;
  /** Rendered when it does not — e.g. a "coming soon" notice, or `null` (the default) to render nothing at all. */
  fallback?: ReactElement | null;
}

/**
 * <FeatureGate>
 * =============================================================================
 * The **FeatureGate Component** named in the Phase 0.4 spec — declaratively
 * shows or hides UI based on whether a platform capability has been released
 * to the current user:
 *
 *   <FeatureGate flag="employee-intelligence">
 *     <EmployeeIntelligenceNavLink />
 *   </FeatureGate>
 *
 *   <FeatureGate flag="transfer-hub" fallback={<ComingSoonNotice />}>
 *     <TransferHubDashboardLink />
 *   </FeatureGate>
 *
 * Deliberately mirrors `<Can>` (Phase 0.3) prop-for-prop in spirit
 * (`children`/`fallback` shape, single declarative gate primitive) — a
 * developer who knows one immediately knows how to read the other, and the
 * two compose naturally for routes that are *both* feature-gated and
 * permission-gated:
 *
 *   <FeatureGate flag="transfer-hub">
 *     <Can permission="transfer.approve">
 *       <ApproveTransferButton />
 *     </Can>
 *   </FeatureGate>
 *
 * Like `<Can>`, this is a *rendering* convenience, not a security boundary —
 * `FeatureFlagGuard` is the actual enforcement point on the backend (hiding
 * a link does not stop a direct API call to a gated route). Both resolve
 * through the same `FeatureFlagResolutionService`, so what `<FeatureGate>`
 * shows and what the API allows can never drift apart — exactly the
 * guarantee `<Can>`/`PermissionResolutionService` give the permission model.
 * =============================================================================
 */
export function FeatureGate({ flag, children, fallback = null }: FeatureGateProps): ReactElement | null {
  const enabled = useFeatureFlag(flag);

  return enabled ? children : fallback;
}
