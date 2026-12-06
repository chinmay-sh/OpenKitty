# Optional Bitwarden sidecar (compose profile "bitwarden"): runs the official Bitwarden CLI's
# `bw serve` so the server can read website logins from Bitwarden cloud (US or EU) or a
# self-hosted Bitwarden / Vaultwarden server.
FROM node:22-alpine
RUN npm install -g @bitwarden/cli@2026.11.1 && npm cache clean --force
COPY entrypoint.sh /entrypoint.sh
USER node
ENTRYPOINT ["sh", "/entrypoint.sh"]
