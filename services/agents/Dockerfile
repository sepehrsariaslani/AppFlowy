# Build from the repository root.
ARG NODE_IMAGE=node:24-alpine
FROM ${NODE_IMAGE}
WORKDIR /app/services/agents
COPY services/agents/package.json services/agents/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY services/agents/auth.js services/agents/integrations.js services/agents/migrate.js \
     services/agents/gmail-reply.js services/agents/mailbox.js \
     services/agents/chatgpt.js services/agents/chatgpt-connect.mjs services/agents/codex.js \
     services/agents/oauth.js services/agents/runtime.js services/agents/scheduler.js \
     services/agents/security.js services/agents/attachments.js services/agents/server.js services/agents/store.js \
     services/agents/tools.js services/agents/schema.sql ./
COPY services/local-mcp/oauth.js /app/services/local-mcp/oauth.js
USER node
EXPOSE 8030
CMD ["node", "server.js"]
