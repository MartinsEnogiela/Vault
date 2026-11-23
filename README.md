# Vault foundation

A local-first Next.js prototype for a medical learning and collaboration platform.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

On Windows PowerShell, use `npm.cmd` if the PowerShell execution policy blocks `npm`.

## Current scope

The prototype includes the two-stage academic model (Preclinicals and Clinicals), a Clinicals course catalogue preview, a local calendar and reminders, and local-first study group/activity creation. Group and activity data currently stays in the browser's localStorage. It is not a multi-user service and does not enforce share-link access.

See `IMPLEMENTATION-NOTES.md` for the current implementation boundary, validation status and next milestone.

### Group activity update
The activity form uses inline required-title validation, accepts a manually typed course/discipline, and adds newly created scheduled activities to the local calendar as Group events. These records remain browser-local until a backend and authenticated sync are implemented.
