# syntax=docker/dockerfile:1
# Compila o site e entrega só arquivos estáticos, por um nginx sem root.
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run lint && npm test && npm run build
# A política de segurança tem uma fonte só (vite.config.ts); aqui vira configuração do nginx.
RUN sed -nE 's/^  ([A-Za-z-]+): (.*)$/add_header \1 "\2" always;/p' dist/_headers > /headers.conf \
  && grep -q "Content-Security-Policy" /headers.conf && rm dist/_headers

FROM nginxinc/nginx-unprivileged:stable-alpine
LABEL org.opencontainers.image.title="Scanify" \
      org.opencontainers.image.description="Scanner e ferramentas de PDF que funcionam inteiros no navegador" \
      org.opencontainers.image.source="https://github.com/matheusassuncaoo/scanify" \
      org.opencontainers.image.licenses="MIT"
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /headers.conf /etc/nginx/scanify-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO /dev/null http://127.0.0.1:8080/healthz || exit 1
