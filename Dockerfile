FROM node:24.22.1-bookworm AS build
WORKDIR /build

COPY package.json package-lock.json ./
COPY native/secure-vault/ ./native/secure-vault/
RUN npm ci --include=dev --no-audit --no-fund
COPY . ./
RUN npm run build \
    && node deploy/railway/prepare-runtime.mjs /runtime \
    && cd /runtime && npm ci --offline --no-audit --no-fund

# Trust only the PGDG signing key published for the Debian repository.
RUN curl --fail --silent --show-error --location \
        https://www.postgresql.org/media/keys/ACCC4CF8.asc -o /tmp/pgdg.asc \
    && test "$(gpg --batch --show-keys --with-colons /tmp/pgdg.asc | awk -F: '$1=="fpr" {print $10; exit}')" \
        = B97B0AFCAA1A47F044F244A07FCC7D46ACCC4CF8

FROM node:24.22.1-bookworm-slim AS pilot
COPY --from=build /tmp/pgdg.asc /etc/apt/keyrings/pgdg.asc
# PGDG's major-specific component keeps libpq on 18 even after a new major is released.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && echo 'deb [signed-by=/etc/apt/keyrings/pgdg.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main 18' > /etc/apt/sources.list.d/pgdg.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends postgresql-client-18 'libpq5=18.*' \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /runtime/ ./
COPY --from=build /build/dist/ ./dist/
ENV NODE_ENV=development
USER node
CMD ["node", "--import", "tsx", "scripts/railwayPilot.start.ts"]
