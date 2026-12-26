# The whole online game in one program, for any host that runs containers.
FROM node:22-slim AS build
WORKDIR /game
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm run build:server

FROM node:22-slim
WORKDIR /game
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /game/dist dist
COPY --from=build /game/dist-server dist-server
USER node
ENV PORT=8080
EXPOSE 8080
CMD ["node", "dist-server/node.js"]
