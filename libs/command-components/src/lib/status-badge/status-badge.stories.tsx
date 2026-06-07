import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatusBadge } from './status-badge';

const meta: Meta<typeof StatusBadge> = {
  component: StatusBadge,
  title: 'Command Components/StatusBadge',
  parameters: { layout: 'centered' },
  argTypes: {
    tone: {
      control: 'select',
      options: ['neutral', 'positive', 'warning', 'danger', 'info'],
    },
  },
};
export default meta;

type Story = StoryObj<typeof StatusBadge>;

export const Neutral: Story = { args: { label: 'Inactive', tone: 'neutral' } };
export const Positive: Story = { args: { label: 'Active', tone: 'positive' } };
export const Warning: Story = { args: { label: 'On Hold', tone: 'warning' } };
export const Danger: Story = { args: { label: 'Overallocated', tone: 'danger' } };
export const Info: Story = { args: { label: 'Completed', tone: 'info' } };

export const AllTones: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
      <StatusBadge label="Neutral" tone="neutral" />
      <StatusBadge label="Positive" tone="positive" />
      <StatusBadge label="Warning" tone="warning" />
      <StatusBadge label="Danger" tone="danger" />
      <StatusBadge label="Info" tone="info" />
    </div>
  ),
};
