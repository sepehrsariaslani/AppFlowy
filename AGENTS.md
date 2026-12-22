# AppFlowy fork — agent instructions

## Start here (every new agent / session)
1. Read [execution roadmap and phase handoff](doc/notion-execution-plan.fa.md) first; this is the current execution queue.
2. Read [detailed parity roadmap](doc/notion-feature-parity-roadmap.fa.md), [gap register](doc/notion-feature-gap-register.fa.md), and [326-item inventory](doc/notion-feature-inventory-326.fa.csv) as needed.
3. Fetch main, inspect current HEAD and working tree, and review the last commits. Do not overwrite or revert user changes. The next task is the explicit handoff pointer in the active phase; if absent, take its first unchecked item, not an unrelated feature.
4. Implement real behavior, add regression coverage, run available checks. Do not mark a feature complete merely because UI or a test file exists. Record failures and platform/Cloud limitations accurately.
5. Update the execution plan and existing roadmap in the same commit, recording exact files, checks run, blockers and next action. Use conventional commit type (feat/fix/style/test/docs etc.) with a concise Persian subject.
6. User requests direct publication to main: use a normal fast-forward push only, never force-push; verify remote main. Respect branch protection and stop if a conflicting change cannot be reconciled.


## Branch policy — `main` only
- Use only the local `main` branch for AppFlowy implementation, checks and commits. Do not create or switch to feature branches or task worktrees.
- Before work, fetch `origin` and fast-forward `main` from `origin/main`. Preserve and reconcile local edits on `main`; never discard them or force-push.
- Push task-related commits directly to `origin/main` after checks, using a normal fast-forward push. Treat `upstream/*` as read-only references, not project work branches.

## Product invariants
- Notion-inspired visual hierarchy, compact neutral workspace, consistent tokens, predictable interaction; preserve AppFlowy data model and upstream compatibility.
- Preserve Persian locale, RTL, Peyda, Jalali dates and existing localization. User explicitly requires every new user-facing label, tooltip, menu, error and empty state to have Persian translation; add Persian and English keys in fa.json/en-US.json and use localization rather than hardcoded English. Preserve directional geometry and light/dark coverage.
- Use existing semantic theme tokens in Material, flowy_infra_ui and appflowy_ui; no arbitrary hardcoded palettes or redundant component libraries. For every new React Web feature or component, inspect the pinned Astryx catalog/docs first and use its existing component(s), composing them before creating custom equivalents. Add a custom component only when Astryx has no suitable one, and follow its tokens and patterns. The main React 18 app must not import Astryx Core directly; new Astryx runtime UI must use a compatible isolated React 19 bundle or follow an explicitly reviewed React upgrade. Keep Flutter/native on its existing design system.
- For React Web, use the checked-in Astryx source of truth at `apps/web/vendor/astryx/packages/core` and its `apps/web/vendor/astryx/packages/themes/neutral` package. Existing building blocks include `AppShell`, `Layout`, `TopNav`, `SideNav`, `Breadcrumbs`, `Button`/`IconButton`, `TextInput`, `TextArea`, `Field`, `CheckboxInput`, `Selector`, `Dialog`/`AlertDialog`, `Drawer`, `Popover`, `DropdownMenu`, `Tooltip`, `TabList`, `Card`, `Badge`, `Avatar`, `Table`, `TreeList`, `EmptyState`, `Skeleton`, `Toast`, and `Calendar`.
- Treat that list as a quick index, not a substitute for checking the pinned catalog. Before making a custom equivalent, read `apps/web/vendor/astryx/packages/core/README.md` and inspect the component API with `pnpm dlx @astryxdesign/cli@0.7.27 component <Name>`. Browse and start from an appropriate page or block template with `pnpm dlx @astryxdesign/cli@0.7.27 template --list` and `pnpm dlx @astryxdesign/cli@0.7.27 template <Name> <output-path>`; compose generated patterns with AppFlowy's real data, permissions, localization and interactions.
- Follow `apps/web/AGENTS.md` for the detailed component groups, React 18/19 boundary and template-editor integration. Preserve existing AppFlowy components when they own product behavior; adopt Astryx presentation incrementally.
- Keep custom themes, accessibility, mobile tap targets and text scaling working.
- Never bypass permission checks, locks, storage or sync. Public forms, agents, integrations and hosted/cloud features require explicit backend support, scoped authorization and failure handling.
- Do not add fake features or remove working behavior to mimic appearance. For unavailable services, report the gap rather than presenting mocks as working.
- A phase is verified only after the acceptance criteria in the execution plan pass. Record any web verification blockers and the exact checks still needed.

## Web-only scope
- Work on the browser-facing web application and its JavaScript services and MCP integrations. Do not modify Rust, Flutter, or native clients.
- Treat Rust and native code as read-only. If an existing Cloud API lacks a required capability, keep the web integration fail-closed and document the limitation.

## Admin console direction — web only
- The canonical Hambaft management console is the existing server-rendered web UI in `services/cloud-legacy/admin_frontend`. Use this monorepo source for the local `/console` preview instead of the separately published Next.js Super Admin image.
- The console is Persian-first and RTL, using its local Peyda font assets. Keep every page, message, form and error in the Persian/RTL shell; preserve English only where it is a user-provided identifier or provider name.
- Scope remains the browser-facing web console. Do not change Rust or Flutter/native clients.
- Preserve existing Cloud authorization and API behavior. Keep the existing working admin console and its deployment; do not remove it or swap production until local web acceptance and an explicit deployment task.
- Do not patch compiled Docker bundles. Build the local preview from `services/cloud-legacy/admin_frontend` and keep this direction and any operational blocker reflected in the execution plan and parity roadmap.

## Production web releases — app.hambaft.ir

- The user's delivery target is `https://app.hambaft.ir`. After completing web changes, build and publish the committed `main` version to this site, then verify the public site and the affected services. A Git push or a local preview alone does not publish the site.
- Use the live deployment configuration in `/root/hambaft-deployment/cloud` and the release procedure in [the production runbook](doc/hambaft-production-deployment.fa.md). Back up configuration and affected data before migrations. Preserve the existing Cloud and console services and retain the previous web release for rollback.
- Deploy the matching Agent image and required additive migrations when web changes depend on Agent APIs. Custom components require the private sandbox runner. Verify the runner and authorization before enabling it. Record any actual production blockers in the execution plan.
- Keep release records and the parity roadmap current. Verify the remote `main` after pushing release records. Never publish uncommitted changes belonging to another session.

## Optional local Mac web preview — port 8003
- Use `http://127.0.0.1:8003` as the standard local preview for the main React web app in `apps/web`. The Vite dev server is the preferred mode so local source edits appear through HMR; `pnpm start` serves the latest built `dist` on the same port.
- Keep Vite's `strictPort` enabled. If port 8003 is occupied, inspect the listener and its working directory before stopping anything; reuse the AppFlowy `apps/web` server when possible, and never silently move this preview to another port.
- The Agent API remains on `127.0.0.1:8030` and is reached through the existing `/agent-api` proxy. Other independent services, including the admin console, keep their explicitly documented ports unless the user asks to consolidate them.
- When completing local web work on this Mac, start or refresh the `apps/web` preview on port 8003 and report whether it is the live Vite dev server or a built preview.
