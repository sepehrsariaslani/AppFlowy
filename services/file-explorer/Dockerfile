ARG NODE_IMAGE=node:24-alpine
FROM ${NODE_IMAGE}
WORKDIR /app/services/file-explorer
COPY services/file-explorer/package.json services/file-explorer/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY services/file-explorer/server.js ./
COPY services/local-mcp/oauth.js /app/services/local-mcp/oauth.js
USER node
EXPOSE 8137
CMD ["node", "server.js"]
