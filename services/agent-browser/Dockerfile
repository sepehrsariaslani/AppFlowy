ARG NODE_IMAGE=node:24-alpine
FROM ${NODE_IMAGE}
WORKDIR /app
RUN apk add --no-cache docker-cli
COPY services/agent-browser/package.json services/agent-browser/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY services/agent-browser/server.js services/agent-browser/network.js ./
USER node
ENTRYPOINT ["node","server.js"]
