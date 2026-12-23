# Agent Studio source attribution

The following components are adapted for Hambaft's data, localization and Astryx presentation.

- OpenBot, https://github.com/CopilotKit/OpenBot (MIT), commit `d36b6edaa489c1bee47f7bd89180f68b278a647d`, `app/src/components/agents/agent-card.tsx` → `src/upstream/agent-card.tsx`.
- OpenMausBot, https://github.com/milind-soni/OpenMausBot (Apache-2.0), commit `b8ac5d86b81df692815e69eb56344b68a5a69a7c`, `src/components/BotPickerList.tsx` → `src/upstream/bot-picker.tsx`.
- Nod, https://github.com/n8n-io/nod (Apache-2.0), commit `0040074e83d2efc43a7d98d7d98b6e1d14e911f9`, `src/web/components/action-card.tsx` → `src/upstream/action-card.tsx`.

- OpenMausBot, https://github.com/milind-soni/OpenMausBot (Apache-2.0), commit `42785cb23c35a38d8bc4a4101c59195d985cee13`, `src/components/skills-finder/FinderQuickPrompt.tsx` → form interaction adapted in `components/app/agents/SkillImportDialog.tsx`.

- OpenMausBot, https://github.com/milind-soni/OpenMausBot (Apache-2.0), commit `42785cb23c35a38d8bc4a4101c59195d985cee13`, `src/lib/send-key.ts` → `components/app/agents/ime-composing.ts`.

License and notice files are retained alongside this record. No enterprise modules, upstream logos, or provider credentials are included.

The workflow canvas and runner implement general workflow concepts independently. The [n8n repository](https://github.com/n8n-io/n8n) is distributed under its Sustainable Use and enterprise terms; its implementation and assets are not copied into the product.
