import type { Meta, StoryObj } from '@storybook/react-vite';
import { TrendBadge } from './trend-badge';

const meta: Meta<typeof TrendBadge> = {
  component: TrendBadge,
  title: 'Command Components/TrendBadge',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof TrendBadge>;

export const Up: Story = {
  args: { direction: 'up', label: '+4.2% vs. last period' },
};

export const Down: Story = {
  args: { direction: 'down', label: '−1.8 pts vs. last period' },
};

export const Stable: Story = {
  args: { direction: 'stable', label: 'No change' },
};

export const InvertedUp: Story = {
  name: 'Up, inverted (rising shortage count — bad news)',
  args: { direction: 'up', label: '+2 critical shortages', invert: true },
};

export const Row: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
      <TrendBadge direction="up" label="+4.2%" />
      <TrendBadge direction="down" label="−1.8 pts" />
      <TrendBadge direction="stable" label="No change" />
      <TrendBadge direction="up" label="+2 shortages" invert />
      <TrendBadge direction="down" label="−3 alerts" invert />
    </div>
  ),
};
