# PWIP — User Guide

**Pool Workforce Intelligence Platform** — navigate and use the platform.

---

## Logging In

1. Navigate to the PWIP URL (e.g. `http://localhost:4200`).
2. Enter your **username** and **password**.
3. Click **Login**. You are redirected to the Dashboard.

Sessions expire after **8 hours**. You will be redirected to the login page when your session expires.

---

## Navigation

The left sidebar organises the platform into sections. What you see depends on your role — sections you don't have access to are hidden automatically.

| Section | Pages | Who can see it |
|---------|-------|----------------|
| **Dashboard** | Home | All |
| **Organization** | Tree / Pool Capacity / Project Staffing / Employee Utilization / Utilization Summary | All |
| **Project Intelligence** | Project detail | All with `project.read` |
| **Transfer Intelligence** | Pipeline / Aging / Source-Destination / Employees / Transfers | All with `transfer.read` |
| **Resource Gap** | Summary / Pools / Critical | All with `organization-query.read` |
| **Resource Planning** | Summary / Pressure / Planning Focus Risk / Balancing Opportunities | All |
| **Executive Intelligence** | Summary / Alerts / Organization Health / Planning Outlook | All |
| **Executive Reporting** | Workforce / Portfolio / Transfers / Pools / Executive Summary | All |

---

## Global Search

Click the search bar in the header (or press **⌘K** / **Ctrl+K**) to search across the platform.

- Type any term — results appear after a short delay.
- Results are grouped by: **Employees**, **Projects**, **Transfers**, **Pools**, **Milestones**.
- Click any result to navigate to the relevant page.
- Press **Escape** to close the search panel.

---

## Dashboard Home

The dashboard gives an at-a-glance view of your workforce:

- **KPI Row** — total employees, active projects, pending transfers, overallocated employees.
- **Visual Insights** — utilization trend, project status breakdown, pool capacity distribution, transfer pipeline chart.
- **Needs Attention** — alerts requiring action.
- **Organization Health** — KPI health indicators.
- **Planning Outlook** — upcoming milestones and transfers.
- **Quick Navigation** — shortcuts to key pages.

---

## Organization Pages

### Tree
Hierarchical view: SBG → ZIC → Pool → Employee. Expand nodes to drill down.

### Pool Capacity
Per-pool capacity metrics: total/active/allocated employees, average utilization.

### Project Staffing
Per-project staffing summary: assigned employees, active allocations, utilization percent.

### Employee Utilization
Per-employee allocation summary: active projects, total allocation %, overallocation flag.

### Utilization Summary
Aggregate utilization roll-ups at SBG, ZIC, and Pool level.

---

## Project Intelligence

Navigate to a project's intelligence page to see:
- Health composite and sub-indicators
- Staffing and allocation details
- Milestone schedule and status
- Financial summary
- Allocation trends and milestone timeline charts

---

## Transfer Intelligence

| Page | What it shows |
|------|---------------|
| Pipeline | All active transfer requests with status |
| Aging | Transfers that have been pending longest |
| Source-Destination | Pool-to-pool transfer flow heatmap |
| Employees | Employee-level transfer history |
| Transfers | Full transfer request detail list |

---

## Resource Gap

| Page | What it shows |
|------|---------------|
| Summary | Org-wide supply vs demand gap |
| Pools | Gap status per pool |
| Critical | Pools with critical shortage |

---

## Resource Planning

| Page | What it shows |
|------|---------------|
| Summary | Planning intelligence overview |
| Pressure | Allocation pressure by pool/project |
| Planning Focus Risk | Projects/pools with planning risks |
| Balancing Opportunities | Rebalancing recommendations |

---

## Executive Intelligence & Reporting

High-level dashboards for senior stakeholders. Covers KPIs, alerts, org health, planning outlook, and full reporting envelopes across workforce, portfolio, transfers, pools, and the executive summary.

---

## Profile Menu

Click your username (top right) to:
- View your roles
- **Log out**

---

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `⌘K` / `Ctrl+K` | Focus global search |
| `Escape` | Close search / menus |

---

## Access Denied

If you see an **Unauthorized** page, you don't have the required permission for that route. Contact your system administrator to request the appropriate role.
