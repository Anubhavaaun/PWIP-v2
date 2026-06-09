import { createContext, ReactNode, useCallback, useContext, useMemo } from 'react';

// =============================================================================
// Resource Allocation Explorer — frontend types (mirrors backend types.ts)
// =============================================================================

export interface ProjectRef {
  projectId: string;
  projectCode: string;
  projectName: string;
  allocationPercent: number;
  allocationType: string;
}

export interface EmployeeRef {
  employeeId: string;
  employeeCode: string;
  name: string;
  designation: string | null;
  gradeCode: string;
  allocationPercent: number;
  allocationType: string;
}

export interface EmployeeAllocationDetail {
  employeeId: string;
  employeeCode: string;
  name: string;
  designation: string | null;
  gradeCode: string;
  gradeName: string;
  sbgCode: string;
  sbgName: string;
  zicCode: string | null;
  zicName: string | null;
  poolCode: string;
  poolName: string;
  isSharedPool: boolean;
  projects: ProjectRef[];
  totalAllocationPercent: number;
  projectCount: number;
  isMultiProject: boolean;
  isOverallocated: boolean;
  isUnderutilized: boolean;
}

export interface ProjectAllocationDetail {
  projectId: string;
  projectCode: string;
  projectName: string;
  projectValueCr: number;
  status: string;
  sbgCode: string;
  sbgName: string;
  zicCode: string;
  zicName: string;
  requiredEngineers: number | null;
  employees: EmployeeRef[];
  allocatedCount: number;
  resourceGap: number | null;
}

export interface AllocationSummary {
  totalEmployees: number;
  totalProjects: number;
  overallocatedCount: number;
  underutilizedCount: number;
  multiProjectCount: number;
  sharedResourceCount: number;
  averageAllocationPercent: number;
}

export interface ResourceAllocationOverview {
  employees: EmployeeAllocationDetail[];
  projects: ProjectAllocationDetail[];
  summary: AllocationSummary;
}

// =============================================================================
// Context
// =============================================================================

export interface ResourceAllocationContextValue {
  fetchOverview: () => Promise<ResourceAllocationOverview>;
}

const ResourceAllocationContext = createContext<ResourceAllocationContextValue | undefined>(undefined);

const STORAGE_KEY = 'pwip.auth.accessToken';

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem(STORAGE_KEY);
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`/api${path}`, { ...init, headers });
  if (!response.ok) throw new Error(`Request to ${path} failed with status ${response.status}`);
  return (await response.json()) as T;
}

export function ResourceAllocationProvider({ children }: { children: ReactNode }) {
  const fetchOverview = useCallback(
    () => apiFetch<ResourceAllocationOverview>('/resource-allocation/overview'),
    [],
  );

  const value = useMemo<ResourceAllocationContextValue>(
    () => ({ fetchOverview }),
    [fetchOverview],
  );

  return (
    <ResourceAllocationContext.Provider value={value}>
      {children}
    </ResourceAllocationContext.Provider>
  );
}

export function useResourceAllocation(): ResourceAllocationContextValue {
  const ctx = useContext(ResourceAllocationContext);
  if (!ctx) throw new Error('useResourceAllocation() must be used within <ResourceAllocationProvider>');
  return ctx;
}
