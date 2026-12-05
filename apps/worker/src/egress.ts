// The Linux computer's only way out in COMPUTER_INTERNET=allowlist mode: an HTTP(S) proxy that
// reaches public addresses of the listed hosts (and their subdomains) and nothing else.
import { pathToFileURL } from "node:url";
import { startEgressProxy } from "./proxy.ts";

export const defaultAllowedHosts = [
  "github.com",
  "githubusercontent.com",
  "pypi.org",
  "pythonhosted.org",
  "registry.npmjs.org",
];

export function hostAllowed(allowed: string[], hostname: string) {
  return allowed.some((entry) => hostname === entry || hostname.endsWith(`.${entry}`));
}

export function allowedHosts(extra = "") {
  return [
    ...defaultAllowedHosts,
    ...extra
      .split(/[\s,]+/)
      .map((host) => host.trim().toLowerCase().replace(/^\*\./, "").replace(/\.$/, ""))
      .filter(Boolean),
  ];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const allowed = allowedHosts(process.env.ALLOWED_HOSTS);
  await startEgressProxy(undefined, {
    host: "0.0.0.0",
    port: Number(process.env.PORT ?? 3128),
    allow: (hostname) => hostAllowed(allowed, hostname),
  });
  console.log(
    `Computer egress proxy on port ${process.env.PORT ?? 3128}; allowed: ${allowed.join(", ")}`,
  );
}
