import { PoolResourceGap, ResourceGapStatus } from './resource-gap-context';
import { OrganizationTree } from '../organization-query/organization-query-context';

export interface HierarchyRow {
  id: string;
  code: string;
  name: string;
  availableEmployees: number;
  requiredEmployees: number;
  headcountGap: number;
  utilizationPercent: number;
  status: ResourceGapStatus;
  poolCount: number;
}

function classifyAggregateStatus(
  headcountGap: number,
  utilizationCapacityGap: number,
  availableUtilizationCapacity: number,
): ResourceGapStatus {
  if (headcountGap > 0) return 'SURPLUS';
  if (headcountGap === 0) return 'BALANCED';
  if (availableUtilizationCapacity > 0 && Math.abs(utilizationCapacityGap) / availableUtilizationCapacity > 0.25) {
    return 'CRITICAL_SHORTAGE';
  }
  return 'SHORTAGE';
}

function aggregatePools(pools: PoolResourceGap[]): Omit<HierarchyRow, 'id' | 'code' | 'name'> {
  const availableEmployees = pools.reduce((s, p) => s + p.supply.availableEmployees, 0);
  const requiredEmployees = pools.reduce((s, p) => s + p.demand.requiredEmployees, 0);
  const headcountGap = availableEmployees - requiredEmployees;
  const availableUtilizationCapacity = pools.reduce((s, p) => s + p.supply.availableUtilizationCapacity, 0);
  const requiredUtilizationCapacity = pools.reduce((s, p) => s + p.demand.requiredUtilizationCapacity, 0);
  const utilizationCapacityGap = availableUtilizationCapacity - requiredUtilizationCapacity;
  const utilizationPercent =
    availableUtilizationCapacity > 0 ? (requiredUtilizationCapacity / availableUtilizationCapacity) * 100 : 0;
  const status = classifyAggregateStatus(headcountGap, utilizationCapacityGap, availableUtilizationCapacity);
  return { availableEmployees, requiredEmployees, headcountGap, utilizationPercent, status, poolCount: pools.length };
}

export function aggregateToSbgRows(pools: PoolResourceGap[], orgTree: OrganizationTree): HierarchyRow[] {
  return orgTree.sbgs
    .map((sbg) => {
      const zicIds = new Set(sbg.zics.map((z) => z.id));
      const sbgPools = pools.filter((p) => p.zic && zicIds.has(p.zic.id));
      if (sbgPools.length === 0) return null;
      return { id: sbg.id, code: sbg.code, name: sbg.name, ...aggregatePools(sbgPools) };
    })
    .filter((r): r is HierarchyRow => r !== null);
}

export function aggregateToZicRows(pools: PoolResourceGap[], orgTree: OrganizationTree): HierarchyRow[] {
  const rows: HierarchyRow[] = [];
  for (const sbg of orgTree.sbgs) {
    for (const zic of sbg.zics) {
      const zicPools = pools.filter((p) => p.zic?.id === zic.id);
      if (zicPools.length === 0) continue;
      rows.push({ id: zic.id, code: zic.code, name: zic.name, ...aggregatePools(zicPools) });
    }
  }
  return rows;
}
