import { File as FsFile } from "expo-file-system";
import { Platform } from "react-native";

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result === "string" && result.includes(",")) {
        resolve(result.slice(result.indexOf(",") + 1));
      } else reject(new Error("the recording could not be read"));
    };
    reader.onerror = () => reject(new Error("the recording could not be read"));
    reader.readAsDataURL(blob);
  });
}

/** Reads a finished recording as base64 so it can be sent for transcription. */
export async function recordingToBase64(uri: string): Promise<string> {
  if (Platform.OS === "web") return await blobToBase64(await (await fetch(uri)).blob());
  return await new FsFile(uri).base64();
}

/** The recorder writes m4a (MPEG-4 audio) natively and webm on the web. */
export const recordingMime = () => (Platform.OS === "web" ? "audio/webm" : "audio/mp4");
