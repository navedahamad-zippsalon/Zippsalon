import { Pressable, StyleSheet, Text, View } from "react-native";
import { staffColors as colors } from "../../../../theme/staffTheme";
import PortfolioMedia from "./PortfolioMedia";

export default function PortfolioPostCard({ post, onPress }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={post.caption || "View portfolio post"} onPress={onPress} style={styles.card}>
    <PortfolioMedia key={post.media?.[0]?.id || post.id} media={post.media?.[0]} compact />
    <View style={styles.body}>
      {post.status && post.status !== "PUBLISHED" && <Text style={styles.status}>{post.status}</Text>}
      <Text numberOfLines={2} style={styles.caption}>{post.caption || "View post"}</Text>
      <View style={styles.counts}>
        {typeof post.likesCount === "number" && <Text style={styles.count}>{post.likesCount} likes</Text>}
        {typeof post.commentsCount === "number" && <Text style={styles.count}>{post.commentsCount} comments</Text>}
      </View>
    </View>
  </Pressable>;
}
const styles = StyleSheet.create({
  card: { flex: 1, maxWidth: "49%", backgroundColor: colors.surface, borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: colors.border },
  body: { padding: 12, gap: 7 },
  caption: { color: colors.text, fontSize: 14, fontWeight: "600", lineHeight: 20 },
  counts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  count: { color: colors.muted, fontSize: 11 },
  status: { color: colors.primary, fontSize: 10, fontWeight: "700" },
});
