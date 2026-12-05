/**
 * Text shaping for spoken replies: strip what should not be voiced, then split
 * into speakable chunks (first sentence alone, then ~180-character groups).
 */

/** Remove Markdown, links and emoji so only words worth hearing remain. */
export function stripForSpeech(text: string): string {
  return text
    .replace(/^>>.*$/gm, "") // server status lines
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // links keep their label
    .replace(/[#*_`>|]/g, "") // Markdown punctuation
    .replace(/\p{Extended_Pictographic}/gu, "") // emoji
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Split a reply for speech: the first sentence stands alone so it can be voiced
 * while the rest is still being prepared, then ~180-character chunks at
 * sentence boundaries.
 */
export function splitForSpeech(text: string): string[] {
  const sentences = (
    text
      .replace(/\s+/g, " ")
      .trim()
      .match(/[^.!?…]+[.!?…]*["')\]]*\s*/g) ?? [text]
  )
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let buffer = "";
  for (const sentence of sentences) {
    const limit = chunks.length === 0 ? 0 : 180;
    if (buffer && `${buffer} ${sentence}`.length > limit) {
      chunks.push(buffer);
      buffer = sentence;
    } else buffer = buffer ? `${buffer} ${sentence}` : sentence;
  }
  if (buffer) chunks.push(buffer);
  return chunks;
}

/**
 * Speech-to-text often answers silence with punctuation-only text such as "."
 * or " ". A transcript is only worth acting on when it holds a letter or digit
 * (any script), so this is the shared "nothing was heard" test.
 */
export function isMeaningfulTranscript(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}
