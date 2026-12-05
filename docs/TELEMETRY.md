# Telemetry

OpenKitty sends no telemetry. There is no analytics SDK, no account, and no phone-home in this project.

The bundled CopilotKit SDK ships with its own telemetry, which is disabled by default: `COPILOTKIT_TELEMETRY_DISABLED` defaults to `true` and `DO_NOT_TRACK` defaults to `1`. The `CPK_TELEMETRY_ID` and `COPILOTKIT_TELEMETRY_SAMPLE_RATE` variables are no longer used.

The only way to enable the SDK's telemetry is to set `COPILOTKIT_TELEMETRY_DISABLED=false` explicitly in the server environment and restart the API. The default installs never do this.
