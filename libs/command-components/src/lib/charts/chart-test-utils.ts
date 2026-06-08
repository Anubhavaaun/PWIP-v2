/**
 * Chart test utilities (test-only — never exported from `index.ts`)
 * =============================================================================
 * jsdom — the environment every `*.spec.tsx` in this workspace runs under
 * (`environment: 'jsdom'`, `vite.config.mts`) — implements neither
 * `ResizeObserver` nor a meaningful `getBoundingClientRect` (it always
 * returns an all-zero `DOMRect`). Recharts' `<ResponsiveContainer>` —
 * the ONE Recharts primitive every chart wrapper in this family renders
 * through — depends on both: it instantiates a `ResizeObserver` to track its
 * host element's size (gracefully no-op'ing when the global is absent — see
 * `ResponsiveContainer.js`'s own `typeof ResizeObserver === 'undefined'`
 * guard) and reads `getBoundingClientRect()` to seed its initial measurement.
 *
 * Without this shim, every chart wrapper still RENDERS (Recharts degrades to
 * a `0 × 0` figure rather than throwing) — but a `0 × 0` `<svg>` is exactly
 * the shape an empty/broken chart would also produce, which would make these
 * rendering tests worthless as a signal. `installChartTestEnvironment` gives
 * jsdom a believably-sized container instead, so a rendering test that finds
 * a populated `<svg>` is actually testing "the chart drew its geometry," not
 * "Recharts degraded gracefully to nothing."
 * =============================================================================
 */
export function installChartTestEnvironment(): void {
  class ResizeObserverStub {
    observe(): void {
      /* intentionally inert — see this file's header for why a no-op is correct here */
    }
    unobserve(): void {
      /* intentionally inert */
    }
    disconnect(): void {
      /* intentionally inert */
    }
  }

  if (typeof globalThis.ResizeObserver === 'undefined') {
    // @ts-expect-error — jsdom has no native ResizeObserver; this stub is test-environment-only.
    globalThis.ResizeObserver = ResizeObserverStub;
  }

  Element.prototype.getBoundingClientRect = function getBoundingClientRectStub(): DOMRect {
    return {
      width: 480,
      height: 320,
      top: 0,
      left: 0,
      right: 480,
      bottom: 320,
      x: 0,
      y: 0,
      toJSON: () => '',
    } as DOMRect;
  };
}
