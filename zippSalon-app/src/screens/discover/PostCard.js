import { memo } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Card } from "../../components/Card";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { Thumb } from "../../components/Thumb";
import { ReelPlayer } from "./ReelPlayer";
import { colors } from "../../theme/colors";
import { fonts } from "../../theme/fonts";
import { compactNumber, timeAgo } from "../../utils/format";

const BADGES = {
  reel: { icon: "reel", label: "Reel" },
  post: { icon: "scissors", label: "Style post" },
};

// Keep images between portrait (4:5) and wide (16:9) so one odd photo
// cannot make a card huge or tiny. Most posts have no size info, so 4:5 is the default.
function imageAspectRatio(media) {
  if (!media?.width || !media?.height) return 4 / 5;
  const ratio = media.width / media.height;
  return Math.min(16 / 9, Math.max(4 / 5, ratio));
}

// Every handler is called with this card's post, e.g. onLike(post).
// A handler that is not passed in simply does nothing.
//
// isActive: this post is the one on screen (only then does a reel get a real video player).
// autoplay: the active reel may start playing on its own (true on Wi-Fi).
function PostCardBase({
  post,
  isActive,
  autoplay,
  isFollowing,
  onOpenSalon,
  onBook,
  onLike,
  onComments,
  onShare,
  onMore,
  onFollow,
}) {
  const withPost = (handler) => (handler ? () => handler(post) : undefined);
  const firstMedia = post.media[0];
  // Second line under the name, e.g. "Glamour Salon · 3h"
  const showSalonName = post.salon.name && post.salon.name !== post.author.name;
  const subtitle = [showSalonName ? post.salon.name : null, timeAgo(post.createdAt)].filter(Boolean).join(" · ");
  const isReel = post.kind === "reel";
  const showVideoPlayer = isReel && isActive && Boolean(post.videoUrl);
  // Reels have no thumbnail yet, so when not playing they show the gradient with a play icon.
  const imageUri = isReel ? null : post.image;
  const mediaStyle = { width: "100%", aspectRatio: imageAspectRatio(firstMedia) };

  return (
    <Card style={styles.card}>
      <Pressable
        onPress={withPost(onOpenSalon)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${post.salon.name}`}
        style={styles.mediaWrap}
      >
        {showVideoPlayer ? (
          <ReelPlayer uri={post.videoUrl} autoplay={autoplay} style={mediaStyle} />
        ) : (
          <Thumb uri={imageUri} seed={post.id} style={mediaStyle} />
        )}

        <View style={styles.badge}>
          <Icon name={BADGES[post.kind].icon} size={14} color={colors.primary} />
          <Text style={styles.badgeText}>{BADGES[post.kind].label}</Text>
        </View>

        {isReel && !showVideoPlayer && (
          <View style={styles.playWrap} pointerEvents="none">
            <View style={styles.playButton}>
              <Ionicons name="play" size={24} color={colors.white} />
            </View>
          </View>
        )}
      </Pressable>

      <View style={styles.body}>
        <View style={styles.authorRow}>
          <Thumb seed={post.salon.id || post.id} style={styles.avatar} />
          <View style={styles.authorText}>
            <Text style={styles.author} numberOfLines={1}>{post.author.name}</Text>
            {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
          </View>

          {onFollow && Boolean(post.salon.id) && (
            <Pressable
              onPress={withPost(onFollow)}
              hitSlop={6}
              style={[styles.followChip, isFollowing && styles.followChipActive]}
              accessibilityRole="button"
              accessibilityLabel={isFollowing ? `Unfollow ${post.salon.name}` : `Follow ${post.salon.name}`}
              accessibilityState={{ selected: isFollowing }}
            >
              <Text style={[styles.followText, isFollowing && styles.followTextActive]}>
                {isFollowing ? "Following" : "+ Follow"}
              </Text>
            </Pressable>
          )}

          {onMore && (
            <Pressable onPress={withPost(onMore)} hitSlop={10} accessibilityRole="button" accessibilityLabel="More options">
              <Ionicons name="ellipsis-horizontal" size={18} color={colors.muted} />
            </Pressable>
          )}
        </View>

        {post.caption ? (
          <Text style={styles.caption} numberOfLines={4}>
            {post.caption}
          </Text>
        ) : null}

        <View style={styles.actions}>
          <View style={styles.actionGroup}>
            <Pressable
              onPress={withPost(onLike)}
              hitSlop={8}
              style={styles.action}
              accessibilityRole="button"
              accessibilityLabel={post.isLiked ? "Unlike" : "Like"}
              accessibilityState={{ selected: post.isLiked }}
            >
              <Ionicons
                name={post.isLiked ? "heart" : "heart-outline"}
                size={20}
                color={post.isLiked ? colors.rose : colors.inkSoft}
              />
              <Text style={[styles.actionText, post.isLiked && { color: colors.rose }]}>
                {compactNumber(post.likeCount)}
              </Text>
            </Pressable>

            <Pressable
              onPress={withPost(onComments)}
              hitSlop={8}
              style={styles.action}
              accessibilityRole="button"
              accessibilityLabel={`Comments, ${post.commentCount}`}
            >
              <Ionicons name="chatbubble-outline" size={19} color={colors.inkSoft} />
              <Text style={styles.actionText}>{compactNumber(post.commentCount)}</Text>
            </Pressable>

            <Pressable
              onPress={withPost(onShare)}
              hitSlop={8}
              style={styles.action}
              accessibilityRole="button"
              accessibilityLabel="Share"
            >
              <Ionicons name="paper-plane-outline" size={19} color={colors.inkSoft} />
            </Pressable>
          </View>

          <Button title="Book this look" size="sm" onPress={withPost(onBook)} />
        </View>
      </View>
    </Card>
  );
}

// memo: a card only re-renders when its own post (or a handler) changes, which keeps long feeds smooth.
export const PostCard = memo(PostCardBase);

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 20,
    marginBottom: 18,
  },
  // The card keeps its shadow; only the image area is clipped to the rounded corners.
  mediaWrap: {
    overflow: "hidden",
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
  },
  badge: {
    position: "absolute",
    top: 12,
    left: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  badgeText: {
    ...fonts.bodyBold,
    fontSize: 11,
    color: colors.ink,
  },
  playWrap: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  playButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 3,
  },
  body: {
    padding: 14,
  },
  authorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  authorText: {
    flex: 1,
  },
  author: {
    ...fonts.heavy,
    fontSize: 13,
    color: colors.ink,
  },
  subtitle: {
    ...fonts.body,
    fontSize: 11.5,
    color: colors.muted,
    marginTop: 1,
  },
  followChip: {
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  followChipActive: {
    backgroundColor: colors.primaryTint,
    borderColor: colors.primaryTint,
  },
  followText: {
    ...fonts.bodyBold,
    fontSize: 12,
    color: colors.primary,
  },
  followTextActive: {
    color: colors.inkSoft,
  },
  caption: {
    ...fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkSoft,
    marginTop: 8,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 12,
  },
  actionGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  actionText: {
    ...fonts.bodyBold,
    fontSize: 13,
    color: colors.inkSoft,
  },
});
