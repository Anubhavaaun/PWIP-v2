import type { Meta, StoryObj } from '@storybook/react-vite';
import { SummaryCard } from './summary-card';

const meta: Meta<typeof SummaryCard> = {
  component: SummaryCard,
  title: 'Command Components/SummaryCard',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof SummaryCard>;

export const Basic: Story = {
  args: { label: 'Total Employees', value: 248 },
};

export const WithDescription: Story = {
  args: { label: 'Average Utilization', value: '76.4%', description: 'Across 12 employee pools' },
};

export const WithIcon: Story = {
  args: { label: 'Active Projects', value: 34, description: '6 nearing completion', icon: '📁' },
};

export const Interactive: Story = {
  args: {
    label: 'Organization Tree',
    value: '6 SBGs',
    description: 'View the full hierarchy',
    icon: '🌳',
    onClick: () => alert('Navigating to Organization Tree…'),
  },
};

export const Row: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
      <SummaryCard label="Total Employees" value={248} />
      <SummaryCard label="Allocated" value={196} description="79% of active staff" />
      <SummaryCard label="Available" value={52} />
      <SummaryCard label="Overallocated" value={7} description="Needs attention" />
    </div>
  ),
};
