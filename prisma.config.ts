// =============================================================================
// PWIP — Prisma Development Kit Configuration (Prisma 7)
// =============================================================================
// Centralizes schema location and datasource connection details for the
// Prisma CLI (generate, migrate, studio, validate, format).
//
// The datasource connection string itself continues to live in the `.env`
// file (see `.env.example` for the required `DATABASE_URL` shape, matching
// the PostgreSQL service defined in `docker/docker-compose.yml`).
// =============================================================================

import { defineConfig, env } from 'prisma/config';
import 'dotenv/config';

export default defineConfig({
  schema: './prisma/schema',
  datasource: {
    url: env('DATABASE_URL'),
  },
  migrations: {
    path: './prisma/migrations',
    // Phase 0.2 — Authentication Foundation: seeds the six baseline roles
    // (Admin, CGM, Director, PMO Head, Planner, Viewer) and one development
    // Admin user. Run via `pnpm prisma:seed` or automatically after
    // `prisma migrate dev` / `prisma migrate reset`.
    seed: 'ts-node --compiler-options {\"module\":\"commonjs\"} prisma/seed.ts',
  },
});
