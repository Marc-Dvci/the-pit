# The public replay: The Pit's own engine and screens, with Jira played by the browser. No keys, no site.
FROM node:24.22.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY index.html vite.config.ts tsconfig.json ./
COPY src ./src
COPY static/assets ./static/assets
RUN npx vite build --mode replay

FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY --from=build /app/dist-replay /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
