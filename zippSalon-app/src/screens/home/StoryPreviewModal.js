import { Modal, View, Text, Pressable, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Thumb } from "../../components/Thumb";
import { colors, radius } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

export function StoryPreviewModal({ story, onClose, onVisitSalon }) {
  if (!story) return null;

  const mediaUrl = story.media?.[0]?.url || story.media?.[0]?.thumbnailUrl || null;
  const salonName = story.salon?.name || "ZippSalon Partner";
  const authorName = story.staff?.user
    ? `${story.staff.user.firstName} ${story.staff.user.lastName ?? ""}`.trim()
    : story.vendor
    ? `${story.vendor.firstName} ${story.vendor.lastName ?? ""}`.trim()
    : salonName;
  const salonId = story.salonId || story.salon?.id;

  return (
    <Modal visible={Boolean(story)} animationType="fade" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {mediaUrl ? (
          <Image source={{ uri: mediaUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        ) : (
          <Thumb seed={story.id || 0} style={StyleSheet.absoluteFill} />
        )}
        <LinearGradient
          colors={["rgba(36,18,32,0.7)", "transparent", "rgba(36,18,32,0.88)"]}
          style={StyleSheet.absoluteFill}
        />

        <SafeAreaView style={styles.overlay} edges={["top", "bottom"]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.salon} numberOfLines={1}>
                {salonName}
              </Text>
              <Text style={styles.author} numberOfLines={1}>
                {authorName}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={colors.white} />
            </Pressable>
          </View>

          <View style={styles.footer}>
            {story.caption ? <Text style={styles.caption}>{story.caption}</Text> : null}
            {salonId ? (
              <Pressable
                onPress={() => {
                  onClose?.();
                  onVisitSalon?.(salonId);
                }}
                style={({ pressed }) => [styles.cta, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}
              >
                <Text style={styles.ctaText}>Visit Salon →</Text>
              </Pressable>
            ) : null}
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.bgShell },
  overlay: { flex: 1, justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  salon: { ...fonts.heavy, fontSize: 15, color: colors.white },
  author: { ...fonts.body, fontSize: 12, color: "rgba(255,255,255,0.78)" },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  footer: { gap: 14 },
  caption: { ...fonts.body, fontSize: 14.5, color: colors.white, lineHeight: 20 },
  cta: {
    backgroundColor: colors.white,
    paddingVertical: 14,
    borderRadius: radius.pill,
    alignItems: "center",
  },
  ctaText: { ...fonts.heavy, fontSize: 14, color: colors.primary },
});
