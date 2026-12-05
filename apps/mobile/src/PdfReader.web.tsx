import type { LucideIcon } from "lucide-react-native";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";

interface PdfReaderProps {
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
export default function PdfReader({ url, pageCount }: PdfReaderProps) {
  const c = usePalette();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <Control
            icon={ChevronLeft}
            label="Previous"
            disabled={page <= 1}
            onPress={() => setPage(page - 1)}
          />
          <Text className="text-xs text-muted-foreground">
            {page} / {pageCount}
          </Text>
          <Control
            icon={ChevronRight}
            label="Next"
            disabled={page >= pageCount}
            onPress={() => setPage(page + 1)}
          />
        </View>
        <View className="flex-row items-center gap-2">
          <Control
            icon={Minus}
            label="Zoom out"
            disabled={zoom <= 50}
            onPress={() => setZoom(zoom - 25)}
          />
          <Text className="text-xs text-muted-foreground">{zoom}%</Text>
          <Control
            icon={Plus}
            label="Zoom in"
            disabled={zoom >= 200}
            onPress={() => setZoom(zoom + 25)}
          />
        </View>
      </View>
      <iframe
        key={`${page}:${zoom}`}
        title="PDF document reader"
        src={`${url}#page=${page}&zoom=${zoom}`}
        style={{ height: 570, width: "100%", border: 0, borderRadius: 12, background: c.muted }}
      />
      <Text className="text-xs text-muted-foreground">
        Use the reader toolbar to download or print a copy.
      </Text>
    </View>
  );
}
