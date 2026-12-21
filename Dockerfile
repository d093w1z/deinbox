FROM node:24-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package*.json ./
RUN npm ci

# Used by docker-compose.yml, which mounts the source over /app.
FROM deps AS dev
EXPOSE 3000
CMD ["npm", "run", "dev"]

FROM deps AS build
COPY . .
# The build only checks that these are present; none are kept in the image.
RUN DATABASE_URL=postgres://build@localhost/build \
    REDIS_URL=redis://localhost:6379 \
    REDIS_BULLMQ_URL=redis://localhost:6379 \
    ENCRYPTION_KEY=0000000000000000000000000000000000000000000000000000000000000000 \
    npm run build \
    && npm prune --omit=dev \
    && rm -rf .next/cache && mkdir .next/cache

# Runs the app, the worker or the migrations; see docker-compose.prod.yml.
FROM base AS prod
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/package.json /app/next.config.mjs /app/tsconfig.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/src ./src
COPY --from=build /app/docker/migrations ./docker/migrations
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start"]
