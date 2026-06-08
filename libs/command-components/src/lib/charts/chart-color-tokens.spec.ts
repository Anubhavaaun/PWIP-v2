import { CHART_PALETTE, CHART_TONE_BACKGROUNDS, CHART_TONE_COLORS, chartPaletteColor, resolveChartColor } from './chart-color-tokens';

/**
 * chart-color-tokens.spec
 * =============================================================================
 * The "data transformation" coverage the spec names verbatim for the shared
 * color-resolution helpers every Phase 6.0 chart wrapper calls — the one
 * place the "domain tone wins; palette is the stable fallback" rule actually
 * lives, so every chart's color choice is provably consistent without
 * re-testing the rule six times, once per wrapper.
 * =============================================================================
 */
describe('resolveChartColor', () => {
  it('resolves a domain tone to its mapped color, ignoring position', () => {
    expect(resolveChartColor('positive', 4)).toBe(CHART_TONE_COLORS.positive);
    expect(resolveChartColor('danger', 0)).toBe(CHART_TONE_COLORS.danger);
  });

  it('falls back to a stable, position-keyed palette color when no tone is supplied', () => {
    expect(resolveChartColor(undefined, 0)).toBe(CHART_PALETTE[0]);
    expect(resolveChartColor(undefined, 1)).toBe(CHART_PALETTE[1]);
  });

  it('cycles the palette once the index outgrows it — never returns undefined for a large index', () => {
    const beyondPalette = CHART_PALETTE.length + 2;
    expect(resolveChartColor(undefined, beyondPalette)).toBe(CHART_PALETTE[beyondPalette % CHART_PALETTE.length]);
  });
});

describe('chartPaletteColor', () => {
  it('is stable and repeatable for the same index — re-renders never reshuffle colors', () => {
    expect(chartPaletteColor(2)).toBe(chartPaletteColor(2));
  });

  it('wraps around for indices beyond the palette length', () => {
    expect(chartPaletteColor(CHART_PALETTE.length)).toBe(chartPaletteColor(0));
  });
});

describe('CHART_TONE_COLORS / CHART_TONE_BACKGROUNDS', () => {
  it('defines a color and a background for every ChartTone the palette names', () => {
    const tones: Array<keyof typeof CHART_TONE_COLORS> = ['accent', 'neutral', 'positive', 'warning', 'danger', 'info'];
    for (const tone of tones) {
      expect(CHART_TONE_COLORS[tone]).toEqual(expect.stringContaining('var(--command-color-'));
      expect(CHART_TONE_BACKGROUNDS[tone]).toEqual(expect.stringContaining('var(--command-color-'));
    }
  });
});
