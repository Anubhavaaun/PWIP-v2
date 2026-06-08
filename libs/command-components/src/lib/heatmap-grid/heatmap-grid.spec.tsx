import { render, screen } from '@testing-library/react';
import { HeatmapGrid } from './heatmap-grid';

/**
 * HeatmapGrid.spec
 * =============================================================================
 * Coverage for the spec's named registers ("Severity visualization, Workforce
 * pressure maps, Resource shortage maps") — a rendering test asserting the
 * grid's row/column header shape, an empty-state test for "either axis is
 * empty," and a sparse-cell transformation test: the ONE behavior unique to
 * this wrapper among the family is that `cells` is a SPARSE set keyed by
 * `(rowId, columnId)`, and an unmatched intersection must render as an
 * honest "no reading" cell — neutral-toned, inert, never a fabricated zero
 * (see the component header's `TransferAgingEntry.daysSinceSubmission`
 * cross-reference for the "`null` over derived `0`" discipline this restates).
 * =============================================================================
 */
const ROWS = [{ id: 'alpha', label: 'Pool Alpha' }, { id: 'bravo', label: 'Pool Bravo' }];
const COLUMNS = [{ id: 'low', label: 'Low' }, { id: 'high', label: 'High' }];

describe('HeatmapGrid', () => {
  it('renders one header per row and one per column', () => {
    render(
      <HeatmapGrid
        rows={ROWS}
        columns={COLUMNS}
        cells={[{ rowId: 'alpha', columnId: 'low', value: 12, tone: 'positive' }]}
      />,
    );

    expect(screen.getByRole('row', { name: /Pool Alpha/ })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Low' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'High' })).toBeTruthy();
  });

  it('colors a populated cell by its supplied tone and shows its formatted value', () => {
    const { container } = render(
      <HeatmapGrid
        rows={ROWS}
        columns={COLUMNS}
        cells={[{ rowId: 'alpha', columnId: 'high', value: 67, tone: 'danger' }]}
        valueFormatter={(v) => `${v}%`}
      />,
    );

    const populated = container.querySelector('.command-heatmap-grid__cell--interactive') as HTMLElement;
    expect(populated.textContent).toContain('67%');
    // The cell's tone drives an inline `var(--command-color-*)` pair (verified by eye in
    // Storybook and the live app) — but jsdom's `cssstyle` cannot parse `var(...)` at all
    // (confirmed directly: `el.style.color = 'var(--x, #fff)'` silently leaves `cssText`
    // empty, in jsdom AND when written via `setAttribute('style', ...)`), so there is
    // nothing in the rendered `style`/`getComputedStyle` surface a jsdom test could ever
    // observe here. `data-tone` restates the SAME resolved tone as a plain attribute —
    // the one place this severity classification is assertable without parsing CSS.
    expect(populated.getAttribute('data-tone')).toBe('danger');
  });

  it('renders an unmatched (row, column) intersection as an inert, neutral "no reading" cell — never a fabricated value', () => {
    const { container } = render(<HeatmapGrid rows={ROWS} columns={COLUMNS} cells={[{ rowId: 'alpha', columnId: 'low', value: 5, tone: 'positive' }]} />);

    const cells = container.querySelectorAll('.command-heatmap-grid__cell');
    // Two rows × two columns = four intersections; only one is populated.
    expect(cells).toHaveLength(4);

    const unmatched = Array.from(cells).find((cell) => !cell.classList.contains('command-heatmap-grid__cell--interactive'));
    expect(unmatched).toBeTruthy();
    expect(unmatched?.textContent?.trim()).toBe('');
    expect(unmatched?.getAttribute('aria-label')).toMatch(/no reading/i);
    expect(unmatched?.getAttribute('tabindex')).toBe('-1');
  });

  it('renders an empty state when either axis is empty', () => {
    render(<HeatmapGrid rows={[]} columns={COLUMNS} cells={[]} emptyTitle="No severity map yet" />);
    expect(screen.getByText('No severity map yet')).toBeTruthy();
  });
});
