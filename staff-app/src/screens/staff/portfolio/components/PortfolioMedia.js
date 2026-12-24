import { useState } from "react";
import { Image, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { staffColors as colors } from "../../../../theme/staffTheme";
import { mediaUrl } from "../utils/portfolioHelpers";

export default function PortfolioMedia({ media, compact = false, onError }) {
  const [failed, setFailed] = useState(false);
  const baseUrl = process.env.EXPO_PUBLIC_API_URL;
  const video = media?.type === "VIDEO";
  const url = mediaUrl(media?.url, baseUrl);
  const thumbnail = mediaUrl(video ? media?.thumbnailUrl : media?.url, baseUrl);
  // Some backend videos use the video URL itself as their thumbnail.
  const canShowImage = thumbnail && (!video || thumbnail !== url) && !failed;
  const content = <View style={[styles.frame, compact && styles.compact]}>
    {canShowImage ? <Image source={{ uri: thumbnail }} style={styles.image} resizeMode="cover" onError={() => setFailed(true)} accessibilityLabel="Portfolio photo" />
      : <Text style={styles.placeholder}>{video ? "Video" : "Photo unavailable"}</Text>}
    {video && <Text style={styles.video}>{compact ? "Video" : "Open video ↗"}</Text>}
  </View>;
  if (!video || compact || !url) return content;
  return <Pressable accessibilityRole="link" accessibilityLabel="Open portfolio video" onPress={async () => {
    try { await Linking.openURL(url); } catch { onError?.("This video could not be opened."); }
  }}>{content}</Pressable>;
}

const styles = StyleSheet.create({
  frame: { height: 280, backgroundColor: colors.primarySoft, borderRadius: 16, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  compact: { height: 155, borderRadius: 14 },
  image: { width: "100%", height: "100%" },
  placeholder: { color: colors.muted, fontSize: 13 },
  video: { position: "absolute", bottom: 10, right: 10, color: colors.surface, backgroundColor: colors.text, padding: 7, borderRadius: 8, fontSize: 12 },
});
