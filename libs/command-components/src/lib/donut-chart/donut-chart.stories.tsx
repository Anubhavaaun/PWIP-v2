import type { Meta, StoryObj } from '@storybook/react-vite';
import { DonutChart } from './donut-chart';

const meta: Meta<typeof DonutChart> = {
  component: DonutChart,
  title: 'Command Components/DonutChart',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof DonutChart>;

export const StatusDistribution: Story = {
  name: 'Project status distribution',
  args: {
    data: [
      { id: 'active', label: 'Active', value: 18, tone: 'positive' },
      { id: 'on-hold', label: 'On Hold', value: 4, tone: 'warning' },
      { id: 'at-risk', label: 'At Risk', value: 2, tone: 'danger' },
      { id: 'planned', label: 'Planned', value: 7, tone: 'info' },
    ],
    centerLabel: 'Projects',
  },
  decorators: [(Story) => <div style={{ width: '28rem' }}><Story /></div>],
};

export const ResourceGapCensus: Story = {
  name: 'Resource gap status census',
  args: {
    data: [
      { id: 'balanced', label: 'Balanced', value: 9, tone: 'positive' },
      { id: 'surplus', label: 'Surplus', value: 3, tone: 'info' },
      { id: 'shortage', label: 'Shortage', value: 4, tone: 'warning' },
      { id: 'critical', label: 'Critical Shortage', value: 1, tone: 'danger' },
    ],
    centerLabel: 'Pools',
  },
  decorators: [(Story) => <div style={{ width: '28rem' }}><Story /></div>],
};

export const ToneLessAllocation: Story = {
  name: 'Workforce allocation breakdown — no domain tone',
  args: {
    data: [
      { id: 'allocated', label: 'Allocated', value: 142 },
      { id: 'available', label: 'Available' as string, value: 38 },
      { id: 'overallocated', label: 'Overallocated', value: 11 },
    ],
    centerLabel: 'Employees',
  },
  decorators: [(Story) => <div style={{ width: '28rem' }}><Story /></div>],
};

export const ZeroTotal: Story = {
  name: 'Empty — every slice is zero',
  args: {
    data: [
      { id: 'approved', label: 'Approved', value: 0, tone: 'positive' },
      { id: 'rejected', label: 'Rejected', value: 0, tone: 'danger' },
    ],
  },
  decorators: [(Story) => <div style={{ width: '26rem' }}><Story /></div>],
};

export const Empty: Story = {
  args: { data: [] },
  decorators: [(Story) => <div style={{ width: '26rem' }}><Story /></div>],
};
