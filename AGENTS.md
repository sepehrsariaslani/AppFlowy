# AppFlowy fork — agent instructions

## Start here (every new agent / session)
1. Read [execution roadmap and phase handoff](doc/notion-execution-plan.fa.md) first; this is the current execution queue.
2. Read [detailed parity roadmap](doc/notion-feature-parity-roadmap.fa.md), [gap register](doc/notion-feature-gap-register.fa.md), and [326-item inventory](doc/notion-feature-inventory-326.fa.csv) as needed.
3. Fetch main, inspect current HEAD and working tree, and review the last commits. Do not overwrite or revert user changes. The next task is the explicit handoff pointer in the active phase; if absent, take its first unchecked item, not an unrelated feature.
4. Implement real behavior, add regression coverage, run available checks. Do not mark a feature complete merely because UI or a test file exists. Record failures and platform/Cloud limitations accurately.
5. Update the execution plan and existing roadmap in the same commit, recording exact files, checks run, blockers and next action. Use conventional commit type (feat/fix/style/test/docs etc.) with a concise Persian subject.
6. User requests direct publication to main: use a normal fast-forward push only, never force-push; verify remote main. Respect branch protection and stop if a conflicting change cannot be reconciled.

## Product invariants
- Notion-inspired visual hierarchy, compact neutral workspace, consistent tokens, predictable interaction; preserve AppFlowy data model and upstream compatibility.
- Preserve Persian locale, RTL, Peyda, Jalali dates and existing localization. User explicitly requires every new user-facing label, tooltip, menu, error and empty state to have Persian translation; add Persian and English keys in fa.json/en-US.json and use localization rather than hardcoded English. Preserve directional geometry and light/dark coverage.
- Use existing semantic theme tokens in Material, flowy_infra_ui and appflowy_ui; no arbitrary hardcoded palettes or redundant component libraries. For React Web, use the pinned Astryx source at `apps/web/vendor/astryx` as the primary component and design reference. Runtime adoption stays staged until React 19 compatibility and AppFlowy's Persian, Peyda, theme, accessibility and RTL requirements are handled. Keep Flutter/native on its existing design system.
- Keep custom themes, accessibility, mobile tap targets and text scaling working.
- Never bypass permission checks, locks, storage or sync. Public forms, agents, integrations and hosted/cloud features require explicit backend support, scoped authorization and failure handling.
- Do not add fake features or remove working behavior to mimic appearance. For unavailable services, report the gap rather than presenting mocks as working.
- A phase is verified only after the acceptance criteria in the execution plan pass. If local Flutter/Rust or platform builds are unavailable, leave verification open and document exact commands.
