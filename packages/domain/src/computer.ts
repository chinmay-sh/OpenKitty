export interface ComputerCommand {
  id: string;
  command: string;
  /** Full input binding for keyed desktop actions; command is only a short display label. */
  actionHash?: string;
  cwd: string;
  status: "running" | "succeeded" | "failed" | "timed_out" | "interrupted";
  exitCode?: number;
  stdout: string;
  stderr: string;
  truncated: boolean;
  startedAt: string;
  completedAt?: string;
}
export interface ComputerSnapshot {
  enabled: boolean;
  provider: "docker" | "e2b-desktop";
  status: "unconfigured" | "stopped" | "running" | "error";
  workspacePath: "/workspace";
  /** Docker runs with networking off, through the allowlist proxy, or with full internet
   * (COMPUTER_INTERNET); the E2B desktop needs internet for its GUI browser. */
  network: "disabled" | "allowlist" | "enabled";
  message?: string;
  commands: ComputerCommand[];
}
export interface ComputerDirectory {
  path: string;
  entries: { name: string; path: string; type: "file" | "directory" | "symlink"; size: number }[];
}
