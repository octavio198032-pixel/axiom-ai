FROM rust:alpine AS rust-build
WORKDIR /engine
COPY engine/axiom-engine/Cargo.toml engine/axiom-engine/Cargo.lock ./
COPY engine/axiom-engine/src ./src
RUN cargo build --release

FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine AS runtime
ENV NODE_ENV=production
ENV RUST_ENGINE_BIN=/usr/local/bin/axiom-engine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=rust-build /engine/target/release/axiom-engine /usr/local/bin/axiom-engine
COPY server.mjs ./
COPY services ./services
COPY routes ./routes
COPY scripts ./scripts
COPY src ./src
COPY db ./db
EXPOSE 3000
USER node
CMD ["sh", "-c", "npm run db:migrate && node server.mjs"]
