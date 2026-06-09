// =============================================================================
// Resource Allocation Explorer — shared type definitions
// =============================================================================
// These types define the shape of GET /resource-allocation/overview.
// Every figure is a plain number/string/null — no Prisma.Decimal crosses
// this boundary (the service layer normalises them all).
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
