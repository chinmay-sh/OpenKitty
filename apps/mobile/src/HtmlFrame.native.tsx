import { WebView } from "react-native-webview";
import { sandboxedHtml } from "./html-frame";

/** Shows an agent-made HTML page with network requests and navigation blocked. */
export default function HtmlFrame({ html }: { html: string; title?: string }) {
  return (
    <WebView
      source={{ html: sandboxedHtml(html) }}
      originWhitelist={["about:*"]}
      onShouldStartLoadWithRequest={(request) => request.url.startsWith("about:")}
      javaScriptEnabled
      style={{ height: 520 }}
    />
  );
}
