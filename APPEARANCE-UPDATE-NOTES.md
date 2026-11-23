# Vault appearance update

This patch adds:
- Automatic / Light / Dark appearance preferences in Profile settings.
- Automatic mode follows the device/browser `prefers-color-scheme` setting and responds when the system setting changes.
- Existing saved `light` and `dark` preferences are preserved.
- A pre-hydration theme bootstrap to reduce the initial light/dark flash.
- Additional dark-mode surface and text contrast rules for previously missed panels and controls.

## Apply
1. Stop the local development server.
2. Extract this ZIP into your existing `vault-groups-test` folder.
3. Allow replacement of the three files under `vault-foundation/app/`.
4. Restart with `npm.cmd run dev -- --hostname 0.0.0.0`.

Do not clear browser storage. Existing `vault-theme` values of `light` or `dark` remain explicit preferences; users with no saved preference default to Automatic. Choosing Automatic stores `system`.

## Scope and validation
Only `app/page.tsx`, `app/layout.tsx`, and `app/globals.css` are changed. No user data, localStorage keys other than the existing `vault-theme` preference, backend configuration, or production deployment is touched. ZIP integrity and targeted source assertions are checked when packaging. A full Next.js production build and physical-device testing have not been performed.
