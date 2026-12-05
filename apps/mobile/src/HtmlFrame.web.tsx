import { sandboxedHtml } from "./html-frame";

/** An opaque-origin sandbox: scripts run, but cannot reach the app, its storage or the network. */
export default function HtmlFrame({
  html,
  title = "Agent-made page",
}: {
  html: string;
  title?: string;
}) {
  return (
    <iframe
      title={title}
      srcDoc={sandboxedHtml(html)}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      style={{ height: 540, width: "100%", border: 0, borderRadius: 12, background: "#FFF" }}
    />
  );
}
