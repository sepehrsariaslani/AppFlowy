ARG NODE_IMAGE=node:24-alpine
FROM ${NODE_IMAGE}
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY store-journal.js skill-catalog.js page-icons.js page-icons.json ./
COPY skills ./skills
COPY cloud-diagnostics.js database-integrity.js row-details.js row-document.js row-document-operations.js row-blocks.js row-field-conversion.js row-templates.js native-revision.js native-formula-values.js formula-input.js automation-watches.js recurring-templates.js compact-tools.js server.js store.js oauth.js agent-bridge.js tool-query.js tool-profiles.js workspace-tools.js worker-tools.js worker-components.js worker-draft-jobs.js native-row.js native-row-comments.js native-database.js native-document.js native-rollup.js local-semantic.js formula-validator.js ./
RUN node --input-type=module -e "await import('./workspace-tools.js'); await import('./worker-tools.js')"
USER 10001:10001
EXPOSE 8002
CMD ["node", "server.js"]
