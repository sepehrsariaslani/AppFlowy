FROM node:24-slim

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY server.js auth.js analytics.js support.js incidents.js error-catalog.js migrate.js schema.sql collab-sync.proto document-state.js database-state.js database-row-meta.js database-row-document-access.js database-row-creation.js database-mutations.js atomic-database.js atomic-database-view.js atomic-document.js realtime.js file-storage.js ./
USER node
EXPOSE 8080
CMD ["node", "server.js"]
