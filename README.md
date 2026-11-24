# HRMS

## Stage 1: Foundation (done)
Login, Admin / Location HR roles, location access, user and location management.

## Stage 2: Master data
Shifts (Admin only), vendors (Admin only), Add Employee, Employee List, onboarding approvals.

### Updating from Stage 1
1. Copy the `app` and `lib` folders from this zip into your existing `hrms` folder and choose "Replace".
2. Add a line `ENCRYPTION_KEY=...` to your `.env.local` (see `.env.example` for how to generate it).
   Keep a backup copy of this key: without it, stored Aadhaar and bank numbers cannot be read.
3. Stop the site (Ctrl + C) and run `npm run dev` again. No `npm install` or `npm run setup` is needed.

## Stage 3: Attendance register
Register grid (P / A / H), corrections with a reason, bulk upload (CSV) with preview, CSV export and template.

### Updating from Stage 2
1. Copy the `app` and `lib` folders from this zip into your existing `hrms` folder and choose "Replace".
2. Stop the site (Ctrl + C) and run `npm run dev` again. No `npm install`, no `npm run setup`, no new settings.

## Stage 4: Dashboard, pop-up messages, vendor summary
Colourful live dashboard, emoji pop-up messages for every action, Vendor Summary page.

### Updating from Stage 3
1. Copy the `app` and `components` folders from this zip into your existing `hrms` folder and choose "Replace".
2. Stop the site (Ctrl + C) and run `npm run dev` again. No `npm install`, no `npm run setup`, no new settings.

## Stage 5: Employee edits and approvals
Edit employees (Admin saves directly, Location HR sends a request), Approvals page for changes, My Requests page with Admin's replies.

### Updating from Stage 4
1. Copy the `app`, `lib` and `components` folders from this zip into your existing `hrms` folder and choose "Replace".
2. Stop the site (Ctrl + C) and run `npm run dev` again. No `npm install`, no `npm run setup`, no new settings.

## Stage 6: Blacklist, terminate, smoother design
Terminate employees (Admin), blacklist by Aadhaar (blocks re-joining, shows the reason), Aadhaar required for new employees, animated design with loading skeletons.

### Updating from Stage 5
1. Copy the `app`, `components`, `lib`, `db` and `scripts` folders from this zip into your existing `hrms` folder and choose "Replace".
2. Stop the site (Ctrl + C), then run `npm run setup` once. It adds the blacklist table. It is safe to run again.
3. Run `npm run dev`.

## Stage 7: 26th-to-25th pay cycle, overtime register, Excel upload
Attendance and overtime follow the 26th to 25th cycle. Bulk upload reads your own Excel (.xlsx) or CSV sheet: it needs an Emp Code column and one column per date. KCHS1001 and KCHS-1001 are treated as the same ID.

### Updating from Stage 6
1. Copy the `app`, `components`, `lib`, `db` and `scripts` folders and the files `package.json` and `package-lock.json` from this zip into your existing `hrms` folder and choose "Replace".
2. Stop the site (Ctrl + C), then run `npm install` (adds the Excel reader), then `npm run setup` (adds the overtime table and sets the cycle to 26), then `npm run dev`.
