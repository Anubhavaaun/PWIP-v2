import type { Meta, StoryObj } from '@storybook/react-vite';
import { LoadingState } from './loading-state';

const meta: Meta<typeof LoadingState> = {
  component: LoadingState,
  title: 'Command Components/LoadingState',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof LoadingState>;

export const Default: Story = {};

export const CustomLabel: Story = {
  args: { label: 'Loading organization tree…' },
};
