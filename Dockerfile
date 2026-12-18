FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server.mjs ./
COPY scripts ./scripts
COPY services ./services
# routes/ fue eliminado; las rutas actuales viven en server.mjs y services/.
COPY src ./src
COPY db ./db
EXPOSE 3000
USER node
CMD ["node", "server.mjs"]
