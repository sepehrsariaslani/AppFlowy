# Build from the repository root.
ARG NODE_IMAGE=node:24-alpine
FROM ${NODE_IMAGE}
USER root
WORKDIR /app/services/agents
COPY services/agents/package.json services/agents/package-lock.json ./
COPY services/agents/agent-workflows.js services/agents/agent-workflow-policy.js ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
RUN mkdir -p /app/services/local-mcp && ln -s /app/services/agents/node_modules /app/services/local-mcp/node_modules
COPY services/agents/auth.js services/agents/integrations.js services/agents/migrate.js \
     services/agents/gmail-reply.js services/agents/mailbox.js \
     services/agents/chatgpt.js services/agents/chatgpt-connect.mjs services/agents/codex.js \
     services/agents/oauth.js services/agents/search-console.js services/agents/skills-analytics.js services/agents/runtime.js services/agents/scheduler.js services/agents/event-hub.js \
     services/agents/security.js services/agents/attachments.js services/agents/messaging.js services/agents/block-actions.js services/agents/page-conversation.js \
     services/agents/button-slack.js services/agents/button-webhook.js services/agents/button-recipients.js services/agents/server.js services/agents/store.js \
     services/agents/tools.js services/agents/worker.js services/agents/schema.sql \
     services/agents/agent-studio.js services/agents/agent-studio-policy.js services/agents/agent-studio-browser.js services/agents/agent-studio-schema.sql \
     services/agents/workers.js services/agents/worker-placement.js services/agents/worker-generation.js services/agents/worker-http.js services/agents/worker-oauth.js services/agents/worker-sync.js services/agents/worker-managed.js services/agents/worker-values.js services/agents/worker-pacer.js services/agents/worker-admin.js services/agents/workers-schema.sql ./
COPY services/agents/worker-policy.js services/agents/worker-agent-tools.js \
     services/agents/worker-publish-credentials.js services/agents/worker-publication-page.js \
     services/agents/worker-managed-schema.js services/agents/worker-managed-fields.js \
     services/agents/worker-projects.js services/agents/worker-sharing.js services/agents/worker-users.js \
     services/agents/worker-sync-cycle.js services/agents/worker-sync-jobs.js services/agents/worker-sync-values.js \
     services/agents/worker-sync-namespace.js \
     services/agents/worker-webhooks.js services/agents/worker-secrets.js services/agents/worker-secret-access.js services/agents/worker-budgets.js ./
COPY services/workers/sdk/contract.js /app/services/workers/sdk/contract.js
COPY services/agents/chat-library.js services/agents/chat-folders.js ./
COPY services/agents/agent-memory.js ./
COPY services/agents/skill-library.js ./
COPY services/agents/native-skill-library.js services/agents/native-database-library.js ./
COPY services/agents/workspace-capabilities.js services/agents/page-context.js ./
COPY services/agents/worker-page-actions.js ./
COPY services/agents/worker-page-references.js ./
COPY services/agents/worker-page-metadata.js ./
COPY services/agents/worker-database-pages.js ./
COPY services/agents/worker-component-drafts.js services/agents/worker-mcp-drafts.js services/agents/worker-print-templates.js ./
COPY services/agents/worker-view-data.js ./
COPY services/workers/sdk/tool-schema.js services/workers/sdk/oauth-config.js services/workers/sdk/managed-schema.js services/workers/sdk/sync-metadata.js /app/services/workers/sdk/
COPY services/workers/examples/movie-carousel /app/services/workers/examples/movie-carousel
COPY services/workers/examples/diary-book /app/services/workers/examples/diary-book
COPY services/workers/examples/image-map /app/services/workers/examples/image-map
COPY services/local-mcp/*.js /app/services/local-mcp/
COPY services/local-mcp/page-icons.json /app/services/local-mcp/page-icons.json
COPY services/local-mcp/skills /app/services/local-mcp/skills
COPY services/agents/local-dictation.js ./
RUN node --input-type=module -e "await import('./tools.js'); await import('./search-console.js'); await import('./block-actions.js'); await import('./workers.js')"
USER node
EXPOSE 8030
CMD ["node", "server.js"]
