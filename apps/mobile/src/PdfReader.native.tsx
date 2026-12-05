import type { LucideIcon } from "lucide-react-native";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react-native";
import { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import Pdf from "react-native-pdf";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
export interface PdfReaderProps {
  url: string;
  token: string;
  pageCount: number;
}
function Control({
  icon: Icon,
  label,
  disabled,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-11 flex-row items-center gap-1.5 rounded-xl bg-muted px-3 ${
        disabled ? "opacity-40" : "active:opacity-70"
      }`}
    >
      <Icon size={16} color={c.foreground} />
      <Text className="text-sm font-medium text-foreground">{label}</Text>
    </Pressable>
  );
}
export default function PdfReader({ url, token, pageCount }: PdfReaderProps) {
  const c = usePalette();
  const ref = useRef<React.ComponentRef<typeof Pdf>>(null);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1);
  const [error, setError] = useState("");
  const [pages, setPages] = useState(pageCount);
  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <Control
            icon={ChevronLeft}
            label="Previous"
            disabled={page <= 1}
            onPress={() => ref.current?.setPage(page - 1)}
          />
          <Text className="text-xs text-muted-foreground">
            {page} / {pages}
          </Text>
          <Control
            icon={ChevronRight}
            label="Next"
            disabled={page >= pages}
            onPress={() => ref.current?.setPage(page + 1)}
          />
        </View>
        <View className="flex-row items-center gap-2">
          <Control
            icon={Minus}
            label="Zoom out"
            disabled={scale <= 1}
            onPress={() => setScale(Math.max(1, scale - 0.25))}
          />
          <Control
            icon={Plus}
            label="Zoom in"
            disabled={scale >= 3}
            onPress={() => setScale(Math.min(3, scale + 0.25))}
          />
        </View>
      </View>
      {!!error && (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      )}
      <Pdf
        ref={ref}
        source={{ uri: url, headers: { Authorization: `Bearer ${token}` }, cache: false }}
        trustAllCerts={false}
        scale={scale}
        onLoadComplete={(n) => setPages(n)}
        onPageChanged={(p) => setPage(p)}
        onError={(e) => setError(String(e))}
        style={{ height: 530, width: "100%", backgroundColor: c.muted, borderRadius: 12 }}
      />
    </View>
  );
}
