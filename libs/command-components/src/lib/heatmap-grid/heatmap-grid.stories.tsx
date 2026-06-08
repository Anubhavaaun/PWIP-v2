import type { Meta, StoryObj } from '@storybook/react-vite';
import { HeatmapGrid } from './heatmap-grid';

const meta: Meta<typeof HeatmapGrid> = {
  component: HeatmapGrid,
  title: 'Command Components/HeatmapGrid',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof HeatmapGrid>;

const POOLS = [
  { id: 'alpha', label: 'Pool Alpha' },
  { id: 'bravo', label: 'Pool Bravo' },
  { id: 'charlie', label: 'Pool Charlie' },
  { id: 'delta', label: 'Pool Delta' },
];

const TIERS = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'critical', label: 'Critical' },
];

export const WorkforcePressureMap: Story = {
  name: 'Workforce pressure map',
  args: {
    rows: POOLS,
    columns: TIERS,
    cells: [
      { rowId: 'alpha', columnId: 'low', value: 12, tone: 'positive' },
      { rowId: 'bravo', columnId: 'medium', value: 28, tone: 'info' },
      { rowId: 'charlie', columnId: 'high', value: 41, tone: 'warning' },
      { rowId: 'delta', columnId: 'critical', value: 67, tone: 'danger' },
    ],
    valueFormatter: (v) => `${v}%`,
  },
  decorators: [(Story) => <div style={{ width: '34rem' }}><Story /></div>],
};

export const SparseShortageMap: Story = {
  name: 'Sparse shortage map — some intersections have no reading',
  args: {
    rows: [
      { id: 'headcount', label: 'Headcount' },
      { id: 'planning-focus', label: 'Planning-Focus' },
      { id: 'capacity', label: 'Utilization Capacity' },
    ],
    columns: POOLS,
    cells: [
      { rowId: 'headcount', columnId: 'alpha', value: -2, tone: 'warning' },
      { rowId: 'headcount', columnId: 'charlie', value: -6, tone: 'danger' },
      { rowId: 'planning-focus', columnId: 'bravo', value: -1, tone: 'info' },
      { rowId: 'capacity', columnId: 'delta', value: -85, tone: 'danger' },
    ],
    valueFormatter: (v) => `${v}`,
  },
  decorators: [(Story) => <div style={{ width: '34rem' }}><Story /></div>],
};

export const Empty: Story = {
  args: { rows: [], columns: [], cells: [] },
  decorators: [(Story) => <div style={{ width: '28rem' }}><Story /></div>],
};
