import type { Meta, StoryObj } from '@storybook/react-vite';
import { LineTrendChart } from './line-trend-chart';

const meta: Meta<typeof LineTrendChart> = {
  component: LineTrendChart,
  title: 'Command Components/LineTrendChart',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof LineTrendChart>;

const PERIODS = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6'];

export const SingleSeries: Story = {
  args: {
    series: [
      {
        id: 'utilization',
        label: 'Organization utilization',
        tone: 'accent',
        points: PERIODS.map((x, index) => ({ x, y: [68, 71, 74, 73, 78, 81][index] })),
      },
    ],
    valueFormatter: (value) => `${value}%`,
  },
  decorators: [(Story) => <div style={{ width: '32rem' }}><Story /></div>],
};

export const MultipleSeries: Story = {
  name: 'Multiple series with tooltips',
  args: {
    series: [
      {
        id: 'approved',
        label: 'Approved',
        tone: 'positive',
        points: PERIODS.map((x, index) => ({ x, y: [12, 15, 14, 18, 21, 24][index] })),
      },
      {
        id: 'rejected',
        label: 'Rejected',
        tone: 'danger',
        points: PERIODS.map((x, index) => ({ x, y: [4, 3, 5, 2, 3, 2][index] })),
      },
      {
        id: 'pending',
        label: 'Pending',
        tone: 'info',
        points: PERIODS.map((x, index) => ({ x, y: [6, 7, 5, 8, 6, 9][index] })),
      },
    ],
  },
  decorators: [(Story) => <div style={{ width: '34rem' }}><Story /></div>],
};

export const WithGaps: Story = {
  name: 'Series with missing readings',
  args: {
    series: [
      {
        id: 'pool-alpha',
        label: 'Pool Alpha',
        points: [
          { x: 'Q1', y: 70 },
          { x: 'Q2', y: 74 },
          { x: 'Q3', y: null },
          { x: 'Q4', y: 79 },
          { x: 'Q5', y: 82 },
        ],
      },
    ],
    valueFormatter: (value) => `${value}%`,
  },
  decorators: [(Story) => <div style={{ width: '32rem' }}><Story /></div>],
};

export const Empty: Story = {
  args: {
    series: [
      { id: 'utilization', label: 'Organization utilization', points: [] },
    ],
  },
  decorators: [(Story) => <div style={{ width: '28rem' }}><Story /></div>],
};
