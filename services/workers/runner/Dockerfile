ARG NODE_IMAGE=node:24-alpine
FROM ${NODE_IMAGE}
WORKDIR /app/workers/runner
COPY services/workers/runner/package.json services/workers/runner/package-lock.json ./
RUN npm ci --no-audit --no-fund && npm cache clean --force
COPY services/workers/runner/sandbox.js ./sandbox.js
COPY services/workers/sdk /app/workers/sdk
USER 65532:65532
ENTRYPOINT ["node", "--disable-warning=ExperimentalWarning", "/app/workers/runner/sandbox.js"]
