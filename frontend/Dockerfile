# Builds the web frontend and serves it with Caddy (PRD FR-018).
FROM node:26.15.1-alpine AS build

WORKDIR /build

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

FROM caddy:2.11.9-alpine

# Security updates of the Alpine packages released since the base image.
# The capability to bind ports below 1024 is not needed on port 8080, and
# with every capability dropped the binary would not start with it.
RUN apk upgrade --no-cache && setcap -r /usr/bin/caddy

COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /build/dist /srv/app

# Caddy keeps a little state even for plain HTTP; /tmp is writable.
ENV XDG_DATA_HOME=/tmp

USER nobody

EXPOSE 8080
