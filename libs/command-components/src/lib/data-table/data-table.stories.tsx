import type { Meta, StoryObj } from '@storybook/react-vite';
import { DataTable, DataTableColumn } from './data-table';
import { StatusBadge, toneForActive } from '../status-badge/status-badge';

interface SamplePool {
  poolId: string;
  poolCode: string;
  poolName: string;
  totalEmployees: number;
  activeEmployees: number;
  averageUtilizationPercent: number;
  isActive: boolean;
}

const SAMPLE_POOLS: SamplePool[] = [
  { poolId: 'p1', poolCode: 'ENG-CORE', poolName: 'Engineering Core', totalEmployees: 42, activeEmployees: 40, averageUtilizationPercent: 81.25, isActive: true },
  { poolId: 'p2', poolCode: 'ENG-INFRA', poolName: 'Infrastructure', totalEmployees: 18, activeEmployees: 18, averageUtilizationPercent: 64.5, isActive: true },
  { poolId: 'p3', poolCode: 'OPS-FIELD', poolName: 'Field Operations', totalEmployees: 65, activeEmployees: 60, averageUtilizationPercent: 92.1, isActive: true },
  { poolId: 'p4', poolCode: 'LEGACY-01', poolName: 'Legacy Support', totalEmployees: 6, activeEmployees: 0, averageUtilizationPercent: 0, isActive: false },
];

const columns: DataTableColumn<SamplePool>[] = [
  { key: 'code', header: 'Pool Code', render: (row) => row.poolCode, sortAccessor: (row) => row.poolCode },
  { key: 'name', header: 'Pool Name', render: (row) => row.poolName, sortAccessor: (row) => row.poolName },
  { key: 'total', header: 'Total', render: (row) => row.totalEmployees, sortAccessor: (row) => row.totalEmployees, align: 'right' },
  { key: 'active', header: 'Active', render: (row) => row.activeEmployees, sortAccessor: (row) => row.activeEmployees, align: 'right' },
  {
    key: 'utilization',
    header: 'Avg. Utilization',
    render: (row) => `${row.averageUtilizationPercent.toFixed(2)}%`,
    sortAccessor: (row) => row.averageUtilizationPercent,
    align: 'right',
  },
  {
    key: 'status',
    header: 'Status',
    render: (row) => <StatusBadge label={row.isActive ? 'Active' : 'Inactive'} tone={toneForActive(row.isActive)} />,
    align: 'center',
  },
];

const meta: Meta<typeof DataTable<SamplePool>> = {
  component: DataTable,
  title: 'Command Components/DataTable',
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof DataTable<SamplePool>>;

export const SortableAndFilterable: Story = {
  args: {
    caption: 'Pool capacity by employee pool',
    columns,
    rows: SAMPLE_POOLS,
    getRowKey: (row) => row.poolId,
    filterAccessor: (row) => `${row.poolCode} ${row.poolName}`,
    filterPlaceholder: 'Filter by pool code or name…',
    initialSortKey: 'utilization',
    initialSortDirection: 'desc',
    emptyTitle: 'No pools found',
  },
};

export const Empty: Story = {
  args: {
    caption: 'Pool capacity by employee pool',
    columns,
    rows: [],
    getRowKey: (row) => row.poolId,
    filterAccessor: (row) => `${row.poolCode} ${row.poolName}`,
    emptyTitle: 'No pools found',
    emptyDescription: 'There are no employee pools to display yet.',
  },
};

export const WithoutFilter: Story = {
  args: {
    caption: 'Pool capacity by employee pool (no filter)',
    columns,
    rows: SAMPLE_POOLS,
    getRowKey: (row) => row.poolId,
  },
};
