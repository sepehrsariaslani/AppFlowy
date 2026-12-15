ARG NODE_IMAGE=node:24-alpine
FROM ${NODE_IMAGE}
ENV NODE_ENV=production
WORKDIR /app
COPY package.json server.js store.js oauth.js ./
USER 10001:10001
EXPOSE 8002
CMD ["node", "server.js"]
