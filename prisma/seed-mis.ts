/**
 * PWIP — MIS Data Seed Script
 * =============================================================================
 * Loads the real NBCC operational data from the MIS_CLEANSHEET.xlsx workbook
 * into the existing Prisma schema, creating:
 *
 *   • SBG rows for each of the 42 RBG/SBG section codes (col N)
 *   • ZIC rows for each unique Zonal Incharge name per section
 *   • EmployeePool rows — one per ZIC + one shared pool per SBG
 *   • GradeMaster rows mapped from NBCC designation conventions
 *   • Employee rows (730 from RBG SBG sheet)
 *   • Project rows (603 from RBG SBG sheet)
 *   • Allocation rows derived via equal-split (100 / n_projects per employee)
 *
 * Run after the standard seed:
 *   pnpm ts-node -P tsconfig.seed.json prisma/seed-mis.ts
 *
 * Idempotent: all writes use upsert keyed on unique codes.
 * Does NOT modify or delete existing synthetic seed data.
 * =============================================================================
 */

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import * as XLSX from 'xlsx';
import * as path from 'path';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

// ---------------------------------------------------------------------------
// CONSTANTS
// ---------------------------------------------------------------------------

const MIS_PATH = path.resolve(
  process.env.MIS_PATH ??
    '/Users/anubhavsingh/Downloads/MIS_CLEANSHEET.xlsx',
);
const SHEET_NAME = 'RBG SBG';

/** Extract all Zxxx / Zxxxxx codes from a freeform string. */
function extractZcodes(text: string): string[] {
  const found = text.match(/Z\d{4,5}/gi) ?? [];
  return [...new Set(found.map(z => z.toUpperCase()))];
}

/** MIS emp codes are integers; prefix to ensure no collision with existing 'EMP-*' codes. */
const EMP_PREFIX = 'MIS-';

/** Allocation effective date — current financial year start. */
const ALLOC_FROM = new Date('2026-04-01T00:00:00.000Z');

// ---------------------------------------------------------------------------
// DESIGNATION → GRADE MAPPING
// ---------------------------------------------------------------------------
// Maps NBCC designation patterns to grade codes.
// Grades E0-E9 use sequences 11-19 (above the existing synthetic 1-8 range).
// isPlanningFocus covers S3 through E6 per the approved framework.

const MIS_GRADE_CATALOGUE: Array<{
  code: string;
  name: string;
  sequence: number;
  isPlanningFocus: boolean;
}> = [
  { code: 'MIS-W',    name: 'Works Supervisor',         sequence: 10, isPlanningFocus: false },
  { code: 'MIS-S3',   name: 'Senior Supervisor (S3)',   sequence: 11, isPlanningFocus: true  },
  { code: 'MIS-E0',   name: 'Junior Engineer (E0)',     sequence: 12, isPlanningFocus: false },
  { code: 'MIS-E1',   name: 'Project Engineer (E1)',    sequence: 13, isPlanningFocus: true  },
  { code: 'MIS-E2',   name: 'Deputy PM (E2)',           sequence: 14, isPlanningFocus: true  },
  { code: 'MIS-E3',   name: 'Project Manager (E3)',     sequence: 15, isPlanningFocus: true  },
  { code: 'MIS-E4',   name: 'Dy. Gen. Manager (E4)',    sequence: 16, isPlanningFocus: true  },
  { code: 'MIS-E5',   name: 'Asst. Gen. Manager (E5)', sequence: 17, isPlanningFocus: true  },
  { code: 'MIS-E6',   name: 'Gen. Manager (E6)',        sequence: 18, isPlanningFocus: true  },
  { code: 'MIS-E7',   name: 'Exec. Director (E7)',      sequence: 19, isPlanningFocus: false },
  { code: 'MIS-E8',   name: 'Chief Gen. Manager (E8)', sequence: 20, isPlanningFocus: false },
  { code: 'MIS-E9',   name: 'Board / Director (E9)',   sequence: 21, isPlanningFocus: false },
];

/** Maps a raw MIS designation string to one of the grade codes above. */
function gradeCodeForDesignation(desig: string): string {
  const d = desig.toUpperCase();
  if (/\bCMD\b|\bDIRECTOR\b|\bBOARD\b/.test(d)) return 'MIS-E9';
  if (/\bSR\.?\s*ED\b|\bED\s*\(/.test(d)) return 'MIS-E8';
  if (/\bCGM\b/.test(d)) return 'MIS-E8';
  if (/\bGM\b/.test(d)) return 'MIS-E6';
  if (/\bAGM\b/.test(d)) return 'MIS-E5';
  if (/\bDGM\b/.test(d)) return 'MIS-E4';
  if (/\bPM\b|\bSR\.?\s*PM\b/.test(d)) return 'MIS-E3';
  if (/\bDPM\b/.test(d)) return 'MIS-E2';
  if (/\bSPE\b|\bPE\b/.test(d)) return 'MIS-E1';
  if (/\bJE\b|\bJC\b|\bJM\b/.test(d)) return 'MIS-E0';
  if (/\bAM\b|\bM\s*\(/.test(d)) return 'MIS-E2';
  if (/\bW\d/.test(d)) return 'MIS-W';
  if (/\bS3\b|\bS\s*3\b/.test(d)) return 'MIS-S3';
  return 'MIS-E3'; // fallback — mid-level manager
}

// ---------------------------------------------------------------------------
// STAFFING SLAB
// ---------------------------------------------------------------------------

function requiredEngineers(costCr: number | null): number | null {
  if (costCr === null || costCr <= 0) return null;
  if (costCr < 25) return 1;
  if (costCr < 50) return 2;
  if (costCr < 100) return 3;
  if (costCr < 250) return 5;
  if (costCr < 500) return 8;
  return 13; // midpoint of 12–15 for projects > 500 Cr
}

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------

function clean(v: unknown): string {
  return v != null ? String(v).trim() : '';
}

function toCode(raw: string): string {
  return raw.replace(/[^A-Z0-9()._-]/gi, '_').substring(0, 60);
}

// ---------------------------------------------------------------------------
// PARSE MIS WORKBOOK
// ---------------------------------------------------------------------------

interface MisEmployee {
  section: string;
  empCode: string;       // empty string = project-only row
  name: string;
  desig: string;
  zcode: string;         // primary zcode on this row (may be empty)
  projName: string;
  projCostCr: number | null;
  balWlCr: number | null;
  addlResp: string;
  ziName: string;
  disc: string;
  addlZcodes: string[];  // extra zcodes parsed from name + addlResp columns
  isProjectOnly: boolean;
}

function isSectionHeader(val: string): boolean {
  return /RBG|SBG|NSL|HSCL/i.test(val);
}

function parseMisWorkbook(filePath: string): MisEmployee[] {
  const wb = XLSX.readFile(filePath, { cellDates: false });
  const ws = wb.Sheets[SHEET_NAME];
  if (!ws) throw new Error(`Sheet "${SHEET_NAME}" not found in workbook`);

  const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null });
  const rows: MisEmployee[] = [];

  // Carry-forward state
  let currentSection = '';
  let currentZiName  = '';

  for (let i = 0; i < raw.length; i++) {
    const row = raw[i] as (unknown[] | null);
    if (!row) continue;

    // ── Update section carry-forward from col N (index 13) ──────────────────
    const secVal = clean(row[13]);
    if (secVal && isSectionHeader(secVal)) currentSection = secVal;

    if (!currentSection) continue;

    const rawEmpCode = row[1];  // col B
    const empName    = row[2];  // col C
    const desig      = row[3];  // col D
    const rawZcode   = clean(row[5]); // col F
    const projName   = clean(row[6]); // col G
    const rawCost    = row[7];  // col H
    const rawBal     = row[8];  // col I
    const addlResp   = clean(row[9]);  // col J
    const ziName     = clean(row[10]); // col K
    const disc       = clean(row[12]); // col M

    // Update ZI carry-forward whenever we see one
    if (ziName) currentZiName = ziName;

    const isEmpRow = typeof rawEmpCode === 'number' && rawEmpCode > 0;
    const zcode    = rawZcode.startsWith('Z') ? rawZcode : '';
    const isTotalRow = projName.toLowerCase().includes('total');

    // ── Employee row ─────────────────────────────────────────────────────────
    if (isEmpRow) {
      const empCode  = String(Math.round(rawEmpCode as number));
      const nameStr  = clean(empName);
      const desigStr = clean(desig);
      if (!nameStr || !desigStr) continue;

      // Extract additional zcodes from name + addlResp (exclude the primary)
      const nameZcodes  = extractZcodes(nameStr);
      const addlZcodes_ = extractZcodes(addlResp);
      const primary     = zcode ? [zcode] : [];
      const addlZcodes  = [...new Set([...nameZcodes, ...addlZcodes_])].filter(
        z => !primary.includes(z),
      );

      rows.push({
        section: currentSection,
        empCode,
        name:    nameStr.replace(/\s+/g, ' ').trim(),
        desig:   desigStr,
        zcode,
        projName,
        projCostCr: typeof rawCost === 'number' && rawCost > 0 ? rawCost : null,
        balWlCr:   typeof rawBal  === 'number' && rawBal  > 0 ? rawBal  : null,
        addlResp,
        ziName: ziName || currentZiName,
        disc,
        addlZcodes,
        isProjectOnly: false,
      });
      continue;
    }

    // ── Project-only row (no empCode, has zcode + project name) ──────────────
    if (!isEmpRow && zcode && projName && !isTotalRow) {
      rows.push({
        section: currentSection,
        empCode:   '',   // no employee on this row
        name:      '',
        desig:     '',
        zcode,
        projName,
        projCostCr: typeof rawCost === 'number' && rawCost > 0 ? rawCost : null,
        balWlCr:   typeof rawBal  === 'number' && rawBal  > 0 ? rawBal  : null,
        addlResp,
        ziName: ziName || currentZiName,
        disc,
        addlZcodes: [],
        isProjectOnly: true,
      });
    }
  }

  return rows;
}

// ---------------------------------------------------------------------------
// DERIVE STRUCTURED DATA FROM RAW ROWS
// ---------------------------------------------------------------------------

interface MisSbg {
  code: string;
  name: string;
}

interface MisZic {
  code: string;
  name: string;
  sbgCode: string;
}

interface MisPool {
  code: string;
  name: string;
  zicCode: string | null; // null = shared pool for the SBG
  sbgCode: string;
}

interface MisGrade {
  code: string;
}

interface MisEmployeeParsed {
  empCode: string;
  name: string;
  desig: string;
  gradeCode: string;
  poolCode: string;
}

interface MisProject {
  code: string;
  name: string;
  projectValueCr: number;
  balWlCr: number | null;
  status: string;
  zicCode: string;
  sbgCode: string;
}

interface MisAllocation {
  employeeCode: string;
  projectCode: string;
  allocationPercent: number;
  allocationType: string;
}

function deriveStructuredData(rows: MisEmployee[]): {
  sbgs: MisSbg[];
  zics: MisZic[];
  pools: MisPool[];
  employees: MisEmployeeParsed[];
  projects: MisProject[];
  allocations: MisAllocation[];
} {
  const sbgMap = new Map<string, MisSbg>();
  const zicMap = new Map<string, MisZic>();
  const poolMap = new Map<string, MisPool>();

  // Track projects: zcode → project info
  const projectMap = new Map<string, MisProject>();

  // Track employee project count for equal-split calculation
  const empProjCodes = new Map<string, Set<string>>(); // empCode → Set<zcode>

  // --- Pass 1: collect SBGs, ZICs, Pools, Projects ---
  for (const row of rows) {
    const sec = row.section;
    if (!sec) continue;

    // SBG
    const sbgCode = toCode(sec);
    if (!sbgMap.has(sbgCode)) {
      sbgMap.set(sbgCode, { code: sbgCode, name: sec });
    }

    // ZIC (only if ZI name present)
    if (row.ziName) {
      const zicCode = `${sbgCode}__${toCode(row.ziName)}`;
      if (!zicMap.has(zicCode)) {
        zicMap.set(zicCode, { code: zicCode, name: row.ziName, sbgCode });
      }
      // ZIC pool
      const poolCode = `POOL-${zicCode}`;
      if (!poolMap.has(poolCode)) {
        poolMap.set(poolCode, { code: poolCode, name: `${row.ziName} Pool`, zicCode, sbgCode });
      }
    }

    // Shared pool per SBG (for employees with no ZI)
    const sharedPoolCode = `POOL-SHARED-${sbgCode}`;
    if (!poolMap.has(sharedPoolCode)) {
      poolMap.set(sharedPoolCode, {
        code: sharedPoolCode,
        name: `${sec} Shared Pool`,
        zicCode: null,
        sbgCode,
      });
    }

    // Project
    if (row.zcode && row.projName && !row.projName.toLowerCase().includes('total')) {
      const projCode = `MIS-${row.zcode}`;
      if (!projectMap.has(projCode)) {
        // Determine ZIC for this project
        let projZicCode = row.ziName
          ? `${sbgCode}__${toCode(row.ziName)}`
          : null;

        // If no ZI on the project row, scan for a ZI associated with this section
        if (!projZicCode) {
          // Find any ZIC in this SBG
          const fallback = [...zicMap.values()].find(z => z.sbgCode === sbgCode);
          projZicCode = fallback?.code ?? null;
        }

        if (projZicCode) {
          projectMap.set(projCode, {
            code: projCode,
            name: row.projName.substring(0, 120),
            projectValueCr: row.projCostCr ?? 0,
            balWlCr: row.balWlCr,
            status: 'ACTIVE',
            zicCode: projZicCode,
            sbgCode,
          });
        }
      }
    }

    // Track which zcodes this employee is assigned to (for equal-split)
    // Include both the primary zcode (col F) and additional zcodes (col C/J)
    if (row.empCode && !row.isProjectOnly) {
      if (!empProjCodes.has(row.empCode)) empProjCodes.set(row.empCode, new Set());
      if (row.zcode) empProjCodes.get(row.empCode)!.add(`MIS-${row.zcode}`);
      for (const z of row.addlZcodes) {
        empProjCodes.get(row.empCode)!.add(`MIS-${z}`);
      }
    }
  }

  // --- Pass 2: build deduplicated employee list (skip project-only rows) ---
  const seenEmps = new Map<string, MisEmployeeParsed>();

  for (const row of rows) {
    if (row.isProjectOnly) continue;
    const empCode = row.empCode;
    if (!empCode || !row.name || !row.desig) continue;

    if (!seenEmps.has(empCode)) {
      const gradeCode = gradeCodeForDesignation(row.desig);
      const sbgCode = toCode(row.section);

      // Pool: if ZI present → ZIC pool; else → shared pool for the SBG
      let poolCode: string;
      if (row.ziName) {
        const zicCode = `${sbgCode}__${toCode(row.ziName)}`;
        poolCode = `POOL-${zicCode}`;
      } else {
        poolCode = `POOL-SHARED-${sbgCode}`;
      }

      seenEmps.set(empCode, {
        empCode,
        name: row.name.replace(/\s+/g, ' ').trim(),
        desig: row.desig,
        gradeCode,
        poolCode,
      });
    }
  }

  // --- Pass 3: build allocations ---
  // For each employee, link them to all projects they are associated with:
  //   1. Primary zcode on their MIS row (col F)
  //   2. Additional zcodes extracted from name (col C) and addl resp (col J)
  const allocations: MisAllocation[] = [];
  const processed = new Set<string>(); // 'empCode|projCode'

  function addAllocation(empCode: string, projCode: string): void {
    if (!projectMap.has(projCode)) return;
    const key = `${empCode}|${projCode}`;
    if (processed.has(key)) return;
    processed.add(key);
    const nProjects = empProjCodes.get(empCode)?.size ?? 1;
    const allocPct = Math.round((100 / nProjects) * 10) / 10;
    allocations.push({
      employeeCode: empCode,
      projectCode: projCode,
      allocationPercent: allocPct,
      allocationType: nProjects > 1 ? 'SECONDARY' : 'PRIMARY',
    });
  }

  for (const row of rows) {
    if (row.isProjectOnly || !row.empCode) continue;
    if (row.zcode) addAllocation(row.empCode, `MIS-${row.zcode}`);
    for (const z of row.addlZcodes) addAllocation(row.empCode, `MIS-${z}`);
  }

  return {
    sbgs: [...sbgMap.values()],
    zics: [...zicMap.values()],
    pools: [...poolMap.values()],
    employees: [...seenEmps.values()],
    projects: [...projectMap.values()],
    allocations,
  };
}

// ---------------------------------------------------------------------------
// SEED FUNCTIONS
// ---------------------------------------------------------------------------

async function seedMisGrades(): Promise<void> {
  for (const grade of MIS_GRADE_CATALOGUE) {
    await prisma.gradeMaster.upsert({
      where: { code: grade.code },
      create: { ...grade },
      update: { name: grade.name, sequence: grade.sequence, isPlanningFocus: grade.isPlanningFocus },
    });
  }
  console.log(`  ✓ Grades: ${MIS_GRADE_CATALOGUE.length} upserted`);
}

async function seedMisSbgs(sbgs: MisSbg[]): Promise<Map<string, string>> {
  const codeToId = new Map<string, string>();
  for (const sbg of sbgs) {
    const record = await prisma.sBG.upsert({
      where: { code: sbg.code },
      create: { code: sbg.code, name: sbg.name, description: `MIS section: ${sbg.name}` },
      update: { name: sbg.name },
    });
    codeToId.set(sbg.code, record.id);
  }
  console.log(`  ✓ SBGs: ${sbgs.length} upserted`);
  return codeToId;
}

async function seedMisZics(zics: MisZic[], sbgIds: Map<string, string>): Promise<Map<string, string>> {
  const codeToId = new Map<string, string>();
  let seeded = 0;
  for (const zic of zics) {
    const sbgId = sbgIds.get(zic.sbgCode);
    if (!sbgId) continue;
    const record = await prisma.zIC.upsert({
      where: { code: zic.code },
      create: { code: zic.code, name: zic.name, sbgId },
      update: { name: zic.name, sbgId },
    });
    codeToId.set(zic.code, record.id);
    seeded++;
  }
  console.log(`  ✓ ZICs: ${seeded} upserted`);
  return codeToId;
}

async function seedMisPools(
  pools: MisPool[],
  zicIds: Map<string, string>,
): Promise<Map<string, string>> {
  const codeToId = new Map<string, string>();
  let seeded = 0;
  for (const pool of pools) {
    const zicId = pool.zicCode ? zicIds.get(pool.zicCode) ?? null : null;
    const record = await prisma.employeePool.upsert({
      where: { code: pool.code },
      create: { code: pool.code, name: pool.name, zicId },
      update: { name: pool.name, zicId },
    });
    codeToId.set(pool.code, record.id);
    seeded++;
  }
  console.log(`  ✓ Pools: ${seeded} upserted`);
  return codeToId;
}

async function seedMisEmployees(
  employees: MisEmployeeParsed[],
  poolIds: Map<string, string>,
): Promise<Map<string, string>> {
  const gradeRecords = await prisma.gradeMaster.findMany({ select: { id: true, code: true } });
  const gradeCodeToId = new Map(gradeRecords.map(g => [g.code, g.id]));

  const codeToId = new Map<string, string>();
  let seeded = 0;
  for (const emp of employees) {
    const poolId = poolIds.get(emp.poolCode);
    if (!poolId) continue;
    const gradeId = gradeCodeToId.get(emp.gradeCode);
    if (!gradeId) continue;

    const empCode = `${EMP_PREFIX}${emp.empCode}`;
    const record = await prisma.employee.upsert({
      where: { employeeCode: empCode },
      create: {
        employeeCode: empCode,
        name: emp.name,
        designation: emp.desig,
        poolId,
        gradeId,
        isActive: true,
      },
      update: {
        name: emp.name,
        designation: emp.desig,
        poolId,
        gradeId,
      },
    });
    codeToId.set(emp.empCode, record.id);
    seeded++;
  }
  console.log(`  ✓ Employees: ${seeded} upserted`);
  return codeToId;
}

async function seedMisProjects(
  projects: MisProject[],
  zicIds: Map<string, string>,
): Promise<Map<string, string>> {
  const codeToId = new Map<string, string>();
  let seeded = 0;
  for (const proj of projects) {
    const zicId = zicIds.get(proj.zicCode);
    if (!zicId) continue;
    const record = await prisma.project.upsert({
      where: { code: proj.code },
      create: {
        code: proj.code,
        name: proj.name.substring(0, 200),
        projectValue: proj.projectValueCr,
        status: proj.status,
        zicId,
        isActive: true,
      },
      update: {
        name: proj.name.substring(0, 200),
        projectValue: proj.projectValueCr,
        status: proj.status,
        zicId,
      },
    });
    codeToId.set(proj.code, record.id);
    seeded++;
  }
  console.log(`  ✓ Projects: ${seeded} upserted`);
  return codeToId;
}

async function seedMisAllocations(
  allocations: MisAllocation[],
  employeeIds: Map<string, string>,
  projectIds: Map<string, string>,
): Promise<void> {
  let seeded = 0;
  for (const alloc of allocations) {
    const employeeId = employeeIds.get(alloc.employeeCode);
    const projectId  = projectIds.get(alloc.projectCode);
    if (!employeeId || !projectId) continue;

    // Upsert by employeeId+projectId+status (first ACTIVE allocation wins)
    const existing = await prisma.allocation.findFirst({
      where: { employeeId, projectId, status: 'ACTIVE' },
    });
    if (!existing) {
      await prisma.allocation.create({
        data: {
          allocationPercent: alloc.allocationPercent,
          allocationType:    alloc.allocationType,
          status:            'ACTIVE',
          effectiveFrom:     ALLOC_FROM,
          employeeId,
          projectId,
        },
      });
      seeded++;
    }
  }
  console.log(`  ✓ Allocations: ${seeded} created`);
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------

async function wipeMisData(): Promise<void> {
  // FK-safe wipe: delete leaf data only (allocations → employees → projects).
  // SBG / ZIC / Pool infrastructure is left in place and rebuilt via upsert.
  const allocDel = await prisma.allocation.deleteMany({
    where: { employee: { employeeCode: { startsWith: EMP_PREFIX } } },
  });
  const empDel = await prisma.employee.deleteMany({
    where: { employeeCode: { startsWith: EMP_PREFIX } },
  });
  const projDel = await prisma.project.deleteMany({
    where: { code: { startsWith: 'MIS-' } },
  });
  console.log(`  Cleared: ${allocDel.count} alloc, ${empDel.count} emp, ${projDel.count} proj`);
}

async function main(): Promise<void> {
  console.log('PWIP — MIS Data Seed (Full RBG SBG)');
  console.log(`  Source: ${MIS_PATH}`);

  console.log('\n[0/7] Wiping previous MIS data for clean re-seed…');
  await wipeMisData();

  console.log('\n[1/7] Parsing MIS workbook…');
  const rows = parseMisWorkbook(MIS_PATH);
  const empRows  = rows.filter(r => !r.isProjectOnly);
  const projRows = rows.filter(r =>  r.isProjectOnly);
  console.log(`  ${empRows.length} employee rows + ${projRows.length} project-only rows parsed`);

  console.log('\n[2/7] Deriving structured data…');
  const { sbgs, zics, pools, employees, projects, allocations } = deriveStructuredData(rows);
  console.log(`  SBGs: ${sbgs.length}, ZICs: ${zics.length}, Pools: ${pools.length}`);
  console.log(`  Employees: ${employees.length}, Projects: ${projects.length}, Allocations: ${allocations.length}`);

  console.log('\n[3/7] Seeding grades…');
  await seedMisGrades();

  console.log('\n[4/7] Seeding SBGs…');
  const sbgIds = await seedMisSbgs(sbgs);

  console.log('\n[5/7] Seeding ZICs & Pools…');
  const zicIds  = await seedMisZics(zics, sbgIds);
  const poolIds = await seedMisPools(pools, zicIds);

  console.log('\n[6/7] Seeding Employees & Projects…');
  const employeeIds = await seedMisEmployees(employees, poolIds);
  const projectIds  = await seedMisProjects(projects, zicIds);

  console.log('\n[7/7] Seeding Allocations…');
  await seedMisAllocations(allocations, employeeIds, projectIds);

  console.log('\n✅ MIS seed complete.\n');
}

main()
  .catch(e => { console.error('MIS seed failed:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());
