import type { Meta, StoryObj } from '@storybook/react-vite';
import { BarComparisonChart } from './bar-comparison-chart';

const meta: Meta<typeof BarComparisonChart> = {
  component: BarComparisonChart,
  title: 'Command Components/BarComparisonChart',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof BarComparisonChart>;

const POOL_CAPACITY = [
  { id: 'alpha', label: 'Pool Alpha', value: 86, tone: 'positive' as const },
  { id: 'bravo', label: 'Pool Bravo', value: 64, tone: 'warning' as const },
  { id: 'charlie', label: 'Pool Charlie', value: 41, tone: 'danger' as const },
  { id: 'delta', label: 'Pool Delta', value: 92, tone: 'positive' as const },
  { id: 'echo', label: 'Pool Echo', value: 73, tone: 'info' as const },
];

export const VerticalLayout: Story = {
  name: 'Vertical layout — pool capacity comparison',
  args: { data: POOL_CAPACITY, layout: 'vertical', valueFormatter: (v) => `${v}%` },
  decorators: [(Story) => <div style={{ width: '32rem' }}><Story /></div>],
};

export const HorizontalLayout: Story = {
  name: 'Horizontal layout — long category labels',
  args: {
    data: [
      { id: 'shared-engineering', label: 'Shared Engineering Pool', value: -18, tone: 'danger' },
      { id: 'shared-delivery', label: 'Shared Delivery Pool', value: 6, tone: 'positive' },
      { id: 'sbg-north-zic-1', label: 'SBG North · ZIC 1 Pool', value: -9, tone: 'warning' },
      { id: 'sbg-south-zic-2', label: 'SBG South · ZIC 2 Pool', value: 14, tone: 'positive' },
    ],
    layout: 'horizontal',
    valueFormatter: (v) => `${v > 0 ? '+' : ''}${v} pts`,
  },
  decorators: [(Story) => <div style={{ width: '32rem' }}><Story /></div>],
};

export const ToneLessPalette: Story = {
  name: 'No domain tone — stable cycling palette',
  args: {
    data: [
      { id: 'p1', label: 'Project Atlas', value: 1240000 },
      { id: 'p2', label: 'Project Borealis', value: 860000 },
      { id: 'p3', label: 'Project Cascade', value: 2100000 },
      { id: 'p4', label: 'Project Delta', value: 540000 },
    ],
    layout: 'vertical',
    valueFormatter: (v) => `$${(v / 1_000_000).toFixed(1)}M`,
  },
  decorators: [(Story) => <div style={{ width: '32rem' }}><Story /></div>],
};

export const Empty: Story = {
  args: { data: [] },
  decorators: [(Story) => <div style={{ width: '28rem' }}><Story /></div>],
};
