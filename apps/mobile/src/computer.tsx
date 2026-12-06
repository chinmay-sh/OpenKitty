import { BrowserCard } from "@/components/app/computer/browser-card";
import type { BrowserSession } from "../../../packages/domain/src";

/** A browser session in chat or a task: the same card as the Computer tab. */
export function BrowserThreadCard({ browser }: { browser: BrowserSession }) {
  return <BrowserCard browser={browser} />;
}
