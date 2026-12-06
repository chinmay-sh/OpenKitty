# Bitwarden logins

OpenKitty's agent can sign in to websites with logins from your Bitwarden vault, next to the
logins you save in the app (**You → Secret vault → Website logins**). It works with:

- **Bitwarden cloud** (bitwarden.com), the default;
- **Bitwarden cloud EU** (bitwarden.eu);
- a **self-hosted Bitwarden or Vaultwarden** server reachable over HTTPS.

It is off until you set it up, and meant for a single-user OpenKitty server.

## How it works

The OpenKitty server runs Bitwarden's official command-line client (`bw`) itself. At startup it
logs in with your personal API key, unlocks the vault with your master password, and serves the
unlocked vault on `127.0.0.1` inside the server only. Nothing else (the browser worker, the
Linux computer, your network) can reach it. It pulls changes from Bitwarden every 5 minutes.

The agent only ever sees each login's name and site. When it signs in, the server types the
username and password on that login's own site (and its `www.` twin), never anywhere else, and
it asks for your approval in the app first unless you turned on **Always allow** for that login.

Bitwarden items show up when they are **Login** items with an `https://` website address; the
first such address decides the site. Items whose address uses the "Never" match rule are skipped.
Edit Bitwarden logins in Bitwarden; in OpenKitty you can only set **Always allow** on them.

## Enable it

1. **Create a personal API key.** In the Bitwarden web vault go to **Account settings →
   Security → Keys → View API key**. Copy `client_id` (it starts with `user.`) and
   `client_secret`. This works with two-step login turned on.
2. **Add three lines to `.env`** on the server (the file next to `compose.yaml`):

   ```dotenv
   BW_CLIENTID=user.xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
   BW_CLIENTSECRET=your-client-secret
   BW_PASSWORD=your-master-password
   ```

   Leave `BW_SERVER_URL` out for Bitwarden cloud. For another server add it:

   | Your Bitwarden | `BW_SERVER_URL` |
   | --- | --- |
   | Bitwarden cloud (US) | leave it out |
   | Bitwarden cloud (EU) | `https://vault.bitwarden.eu` |
   | Self-hosted Bitwarden or Vaultwarden | its address, e.g. `https://vault.example.com` |

3. **Restart the server** so it reads `.env` again:

   ```sh
   docker compose up -d --force-recreate openkitty
   ```

   (Add the `--profile` flags you normally use, e.g. `--profile browser --profile computer`;
   they don't matter for Bitwarden.)

4. **Check it.** Open **You → Secret vault**. The **Bitwarden** card says *Connected* with the
   number of logins found, or shows the exact sign-in error. The server log says the same:

   ```sh
   docker compose logs openkitty | grep Bitwarden
   # [OpenKitty] Bitwarden connected (Bitwarden cloud).
   ```

   Signing in takes a few seconds after the server starts; until then the card says Bitwarden is
   still signing in.

Then ask in chat, for example "sign in to GitHub with my Bitwarden login", and approve the card
that appears.

To turn it off, remove the `BW_` lines and restart the server.

## Running in Docker

Nothing extra is needed with the standard `compose.yaml`:

- the `openkitty` service loads `.env` (its `env_file`), so the `BW_` values reach the server;
- the server image already contains the Bitwarden CLI;
- there is no separate Bitwarden container or compose profile.

### Self-hosted Bitwarden or Vaultwarden in Docker too

If your Bitwarden or Vaultwarden server also runs in Docker, point `BW_SERVER_URL` at the HTTPS
address you use in the browser. Two things must hold **from inside the `openkitty` container**:

- **The address resolves.** A public domain works as is. If the vault runs on the same machine
  and its domain only resolves there (or only on your LAN), map it to the host in a
  `compose.override.yaml` next to `compose.yaml` (Docker Compose loads it automatically):

  ```yaml
  services:
    openkitty:
      extra_hosts:
        - "vault.example.com:host-gateway"
  ```

- **The certificate is trusted.** The Bitwarden CLI refuses plain `http://` addresses and
  checks certificates. A certificate from a public CA (Let's Encrypt, a Cloudflare or Tailscale
  certificate) just works. For your own CA or a self-signed certificate, mount the CA certificate
  and point `NODE_EXTRA_CA_CERTS` at it:

  ```yaml
  services:
    openkitty:
      volumes:
        - ./certs/my-ca.pem:/certs/my-ca.pem:ro
      environment:
        NODE_EXTRA_CA_CERTS: /certs/my-ca.pem
  ```

If the server must use a proxy to reach Bitwarden, `HTTPS_PROXY`, `HTTP_PROXY` and `NO_PROXY`
set for the `openkitty` service are passed to the Bitwarden CLI as well.

## Without Docker

Install the CLI on the machine that runs the server, then set the same `.env` values:

```sh
npm install -g @bitwarden/cli
```

Advanced: if you already run `bw serve` yourself (logged in and unlocked), set
`BITWARDEN_SERVE_URL=http://127.0.0.1:8087` instead of the `BW_` values. Keep `bw serve` on
localhost: it has no password of its own. When both are set, `BITWARDEN_SERVE_URL` wins.

## Troubleshooting

| What the Bitwarden card or log says | What to do |
| --- | --- |
| *Not set up* | All three of `BW_CLIENTID`, `BW_CLIENTSECRET` and `BW_PASSWORD` must be set; restart with `--force-recreate`. |
| *client_id or client_secret is incorrect* | Copy the API key again (Account settings → Security → Keys). For EU or self-hosted, check `BW_SERVER_URL` too: a key only works on its own server. |
| *Invalid master password* (or another unlock error) | Fix `BW_PASSWORD`. If it contains `#` or spaces, wrap it in single quotes in `.env`. |
| *Insecure URL not allowed* | `BW_SERVER_URL` must start with `https://`. |
| A certificate error (*self-signed certificate*, *unable to verify*) | See "The certificate is trusted" above. |
| A network error (*ENOTFOUND*, *ECONNREFUSED*) or a timeout | The container can't reach `BW_SERVER_URL`; see "The address resolves" above. |
| *Bitwarden is still signing in* | Wait a few seconds after a restart and reopen the screen. |
| *The Bitwarden CLI (bw) is not installed* | Only outside Docker: `npm install -g @bitwarden/cli`. |
| *The Bitwarden client stopped* | Restart the server. |
| A new Bitwarden item doesn't show | Changes arrive within 5 minutes; check it is a Login item with an `https://` address. |

## Security notes

- Your master password is in `.env` on the server. Keep that file private (it already holds
  your other keys) and back it up as carefully as the vault itself.
- The unlocked vault is shared by every account on the OpenKitty server; use this on a
  single-user server only.
- The agent never sees passwords and cannot type them into other sites. Each sign-in and each
  submit-like click still waits for your approval unless you allow it always (**You → Secret
  vault → Approvals**).
