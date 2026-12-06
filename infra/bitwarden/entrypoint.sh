#!/bin/sh
# Logs in with a personal API key, unlocks with the master password, and serves the vault on
# port 8087 of the private "vault" network (only the openkitty service can reach it).
set -eu
: "${BW_CLIENTID:?set BW_CLIENTID (Bitwarden web vault: Account settings > Security > Keys > API key)}"
: "${BW_CLIENTSECRET:?set BW_CLIENTSECRET}"
: "${BW_PASSWORD:?set BW_PASSWORD (your master password, needed to unlock the vault)}"
export BITWARDENCLI_APPDATA_DIR=/tmp/bw

# Empty = Bitwarden cloud (US). EU cloud: https://vault.bitwarden.eu. Self-hosted: your URL.
if [ -n "${BW_SERVER_URL:-}" ]; then bw config server "$BW_SERVER_URL" >/dev/null; fi
bw login --apikey >/dev/null
BW_SESSION="$(bw unlock --passwordenv BW_PASSWORD --raw)"
export BW_SESSION
unset BW_PASSWORD BW_CLIENTSECRET

# bw serve only reads its local copy: pull changes from Bitwarden every few minutes.
(
  while sleep "${BW_SYNC_SECONDS:-300}"; do
    wget -q -O /dev/null --post-data= http://127.0.0.1:8087/sync || true
  done
) &
echo "Bitwarden vault unlocked; serving on port 8087"
exec bw serve --hostname all --port 8087
