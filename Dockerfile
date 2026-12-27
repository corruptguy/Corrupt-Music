FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN npm install --global pnpm@11.25.0 --ignore-scripts
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY src/ src/
COPY web/ web/
COPY plugins/ plugins/
COPY test/ test/
RUN node --test

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production CM_CONTAINER=1
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/src ./src
COPY --from=build /app/web ./web
COPY --from=build /app/plugins ./plugins
RUN mkdir music .corrupt && chown node:node .corrupt
USER node
CMD ["node", "src/bot.js"]
