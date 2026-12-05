import { useCallback, useMemo, useState } from "react";
import { Linking, Text, type TextStyle } from "react-native";
import Markdown, { type MarkdownStyles, type RenderRules } from "react-native-markdown-renderer";
import { assistantMarkdown, isSafeAssistantUrl } from "./assistant-markdown";
import { type Palette, usePalette } from "./theme/palette";
import { ErrorNotice } from "./ui";

/** Markdown styles from the theme, so replies read correctly in light and dark. */
function markdownStyles(c: Palette) {
  const text = { color: c.foreground, fontSize: 16, lineHeight: 24 };
  const code = { backgroundColor: c.muted, color: c.foreground };
  const style: Partial<MarkdownStyles> = {
    text,
    paragraph: { marginTop: 0, marginBottom: 8 },
    list: { marginBottom: 8 },
    // The library's list items use flex: 1 (basis 0) and flexWrap: wrap; both collapse items to a
    // narrow column inside a container that shrinks to fit its text (on web `flex: 0` does too).
    // Drop the shorthand so items start at their content width, then fill or shrink within the row.
    listItem: { flex: undefined, flexGrow: 1, flexShrink: 1, flexWrap: "nowrap" },
    listUnorderedItemIcon: {
      marginLeft: 6,
      marginRight: 10,
      lineHeight: 24,
      color: c.mutedForeground,
    },
    listOrderedItemIcon: {
      marginLeft: 6,
      marginRight: 10,
      lineHeight: 24,
      color: c.mutedForeground,
    },
    headingContainer: { marginTop: 10, marginBottom: 4 },
    heading1: { fontSize: 21, lineHeight: 27, fontWeight: "700", color: c.foreground },
    heading2: { fontSize: 19, lineHeight: 25, fontWeight: "700", color: c.foreground },
    heading3: { fontSize: 17, lineHeight: 23, fontWeight: "600", color: c.foreground },
    strong: { fontWeight: "700" },
    link: { color: c.primary, textDecorationLine: "underline" },
    blockquote: { borderLeftWidth: 3, borderLeftColor: c.border, paddingLeft: 12 },
    hr: { backgroundColor: c.border, height: 1 },
    codeInline: { ...code, borderRadius: 4 },
    codeBlock: { ...code, padding: 12, borderRadius: 12 },
  };
  return { text, style };
}

export function AssistantResponse({ content }: { content: string }) {
  const c = usePalette();
  const { text, style } = useMemo(() => markdownStyles(c), [c]);
  const rules = useMemo<RenderRules>(() => {
    const renderCodeBlock: RenderRules["fence"] = (node, _children, _parent, styles) => (
      <Text key={node.key} selectable style={styles.codeBlock as TextStyle}>
        {node.content.replace(/\n$/, "")}
      </Text>
    );
    return {
      textgroup: (node, children) => (
        <Text key={node.key} selectable style={text}>
          {children}
        </Text>
      ),
      image: (node) => (
        <Text key={node.key} selectable style={{ color: c.mutedForeground }}>
          {node.attributes.alt ? `[Image: ${node.attributes.alt}]` : "[Image]"}
        </Text>
      ),
      code_block: renderCodeBlock,
      fence: renderCodeBlock,
    };
  }, [text, c.mutedForeground]);
  const [linkError, setLinkError] = useState("");
  const onLinkPress = useCallback((url: string) => {
    if (!isSafeAssistantUrl(url)) return false;
    setLinkError("");
    void Linking.openURL(url).catch((error) =>
      setLinkError(error instanceof Error ? error.message : String(error)),
    );
    return false;
  }, []);
  return (
    <>
      <Markdown
        markdownit={assistantMarkdown}
        style={style}
        rules={rules}
        onLinkPress={onLinkPress}
      >
        {content}
      </Markdown>
      <ErrorNotice error={linkError} />
    </>
  );
}
