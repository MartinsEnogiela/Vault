# Vault Mobile UX Fix

Based on the tested Personal Learning Foundation source archive.

## Changes
1. Success/info toast notices now dismiss automatically after 3.5 seconds. The existing close button remains available.
2. Opening the Learn section scrolls the page to the top. The Personal Assessments panel has been moved below the stage-specific learning catalogue content (including Clinical discipline browsing and Catalogue Management).
3. On mobile viewports, form controls use a 16px font size to prevent iOS Safari's automatic focus zoom. Inputs/selects/textareas are constrained to the viewport width.

## Scope and safety
- Only `app/page.tsx` and `app/globals.css` are modified.
- Existing localStorage keys and records are unchanged.
- No dependency installation, database, cloud, deployment, or production changes.
- Existing project files outside these two paths are not included in this patch.

## Apply
Extract this ZIP into `C:\Users\DELL\Downloads\vault-groups-test` and allow overwrite of the two matching files. Stop the dev server with Ctrl+C, then restart with `npm.cmd run dev -- --hostname 0.0.0.0` if testing on the phone.
