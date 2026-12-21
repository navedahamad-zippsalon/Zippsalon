import { ScrollView, Pressable, View, Text, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Thumb } from "../../components/Thumb";
import { colors, gradients } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

export function StoriesRow({ vendorStories = [], staffStories = [], onSelect }) {
  const stories = [...vendorStories, ...staffStories];
  if (!stories.length) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.list}
    >
      {stories.map((story, idx) => {
        const isStaff = Boolean(story.staffId || story.staff);
        const author = isStaff
          ? `${story.staff?.user?.firstName || "Stylist"}`
          : story.salon?.name || story.vendor?.firstName || "Salon";
        const imageUri = story.media?.[0]?.thumbnailUrl || story.media?.[0]?.url || null;
        const viewed = Array.isArray(story.views) && story.views.length > 0;

        return (
          <Pressable
            key={story.id || idx}
            onPress={() => onSelect?.(story)}
            style={({ pressed }) => [
              styles.item,
              pressed && { opacity: 0.8, transform: [{ scale: 0.94 }] },
            ]}
          >
            {viewed ? (
              <View style={[styles.ring, styles.ringViewed]}>
                <View style={styles.ringInner}>
                  <Thumb uri={imageUri} seed={story.id || idx} style={styles.avatar} />
                </View>
              </View>
            ) : (
              <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.ring}>
                <View style={styles.ringInner}>
                  <Thumb uri={imageUri} seed={story.id || idx} style={styles.avatar} />
                </View>
              </LinearGradient>
            )}
            <Text style={styles.label} numberOfLines={1}>
              {author}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 20, gap: 14, marginTop: 14 },
  item: { alignItems: "center", width: 68, gap: 5 },
  ring: {
    width: 64,
    height: 64,
    borderRadius: 32,
    padding: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
  ringViewed: {
    backgroundColor: colors.line,
  },
  ringInner: {
    width: "100%",
    height: "100%",
    borderRadius: 30,
    padding: 2,
    backgroundColor: colors.bg,
  },
  avatar: {
    width: "100%",
    height: "100%",
    borderRadius: 28,
  },
  label: {
    ...fonts.bodyBold,
    fontSize: 11,
    color: colors.inkSoft,
    textAlign: "center",
  },
});
