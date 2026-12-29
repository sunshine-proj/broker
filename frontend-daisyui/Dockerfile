# Builds the daisyUI comparison frontend and serves it with Caddy.
#
# It imports modules from ../frontend/src and is served with the same Caddyfile,
# so it needs that folder as a second build context, `shared`:
#
#     docker build --build-context shared=frontend frontend-daisyui
#
# docker-compose.override.yml sets it.
FROM node:26.15.1-alpine AS build

# The folders keep the layout of the repository: vite.config.ts, tsconfig.json
# and index.css refer to ../frontend/src.
WORKDIR /build/frontend-daisyui

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY --from=shared src /build/frontend/src
COPY . .
RUN npm run build

FROM caddy:2.11.9-alpine

# As in frontend/Dockerfile: Alpine's security updates, and no capability on
# the binary, which could not start with every capability dropped.
RUN apk upgrade --no-cache && setcap -r /usr/bin/caddy

COPY --from=shared Caddyfile /etc/caddy/Caddyfile
COPY --from=build /build/frontend-daisyui/dist /srv/app

# Caddy keeps a little state even for plain HTTP; /tmp is writable.
ENV XDG_DATA_HOME=/tmp

USER nobody

EXPOSE 8080
