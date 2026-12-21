import { useCallback, useState } from "react";
import { View, Text, FlatList, Pressable, RefreshControl, ActivityIndicator, Linking, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Icon } from "../../components/Icon";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, useIsFocused } from "@react-navigation/native";
import { useNetworkState, NetworkStateType } from "expo-network";
import { AppText } from "../../components/AppText";
import { EmptyState, ErrorState } from "../../components/States";
import { useCoords } from "../../hooks/useCoords";
import { useAppActive } from "../../hooks/useAppActive";
import { feedErrorMessage } from "../../api/feed";
import { PostCard } from "./PostCard";
import { FeedSkeleton } from "./FeedSkeleton";
import { useFeed, useFollowedSalons } from "./useFeed";
import { useFeedActions } from "./useFeedActions";
import { CommentsSheet } from "./CommentsSheet";
import { PostMenu } from "./PostMenu";
import { useVisiblePost } from "./useVisiblePost";
import { colors, radius } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

const TABS = [
  { key: "foryou", label: "For You" },
  { key: "following", label: "Following" },
  { key: "nearby", label: "Nearby", icon: "pin" },
];

// One shared empty list, so the cards don't all re-render while followed salons load.
const NO_SALONS = [];

const EMPTY_MESSAGES = {
  foryou: { title: "No posts yet", message: "Salons haven't shared any looks yet. Check back soon!" },
  following: { title: "Nothing here yet", message: "Follow a few salons to fill this feed." },
  nearby: { title: "No posts nearby", message: "Salons around you haven't posted yet." },
};

export function DiscoverScreen() {
  const nav = useNavigation();
  const [tab, setTab] = useState("foryou");
  // Only ask for location when the user opens the Nearby tab.
  const location = useCoords({ enabled: tab === "nearby" });
  const feed = useFeed(tab, location.coords);
  const actions = useFeedActions();
  const followedSalons = useFollowedSalons();
  const followedIds = followedSalons.data ?? NO_SALONS;

  // The post whose comments sheet / "⋯" menu is open (null = closed).
  const [commentsPost, setCommentsPost] = useState(null);
  const [menuPost, setMenuPost] = useState(null);

  // Which reel may play: the post on screen, but only while the user is actually
  // looking at the feed (this tab is open, the app is in front, and no sheet covers it).
  const { visiblePostId, onViewableItemsChanged, viewabilityConfig } = useVisiblePost();
  const isFocused = useIsFocused();
  const isAppActive = useAppActive();
  const isSheetOpen = Boolean(commentsPost || menuPost);
  const activePostId = isFocused && isAppActive && !isSheetOpen ? visiblePostId : null;

  // Videos start on their own only on Wi-Fi, so we don't use the user's mobile data.
  const network = useNetworkState();
  const autoplay = network.type === NetworkStateType.WIFI;

  // Handlers receive the post, so the same function is reused for every card
  // (this lets PostCard's memo skip re-rendering cards that did not change).
  const openSalon = useCallback((post) => {
    if (post.salon.id) nav.navigate("Salon", { id: post.salon.id });
  }, [nav]);

  const bookSalon = useCallback((post) => {
    if (post.salon.id) nav.navigate("Booking", { salonId: post.salon.id });
  }, [nav]);

  const renderPost = useCallback(
    ({ item }) => (
      <PostCard
        post={item}
        isActive={item.id === activePostId}
        autoplay={autoplay}
        isFollowing={followedIds.includes(item.salon.id)}
        onOpenSalon={openSalon}
        onBook={bookSalon}
        onLike={actions.toggleLike}
        onComments={setCommentsPost}
        onShare={actions.sharePost}
        onMore={setMenuPost}
        onFollow={actions.toggleFollow}
      />
    ),
    [activePostId, autoplay, followedIds, openSalon, bookSalon, actions.toggleLike, actions.sharePost, actions.toggleFollow]
  );

  // Decides what to show when there are no posts in the list:
  // loading, location needed, an error, or a friendly empty message.
  function renderEmpty() {
    if (tab === "nearby" && (location.status === "idle" || location.status === "loading")) {
      return <FeedSkeleton />;
    }

    if (tab === "nearby" && location.status === "denied") {
      return (
        <EmptyState
          icon="pin"
          title="Turn on location"
          message="Allow location access to see looks from salons near you."
          actionLabel={location.canAskAgain ? "Allow location" : "Open settings"}
          onAction={location.canAskAgain ? location.retry : () => Linking.openSettings()}
        />
      );
    }

    if (feed.isLoading) {
      return <FeedSkeleton />;
    }

    if (feed.isError) {
      if (feed.error?.response?.data?.code === "PROFILE_INCOMPLETE") {
        return (
          <EmptyState
            icon="user"
            title="Complete your profile"
            message="Add your name, date of birth, gender and address to explore looks."
            actionLabel="Edit profile"
            onAction={() => nav.navigate("Tabs", { screen: "Profile" })}
          />
        );
      }
      return <ErrorState message={feedErrorMessage(feed.error)} onRetry={feed.refresh} />;
    }

    const empty = EMPTY_MESSAGES[tab];
    return (
      <EmptyState
        title={empty.title}
        message={empty.message}
        actionLabel={tab === "foryou" ? undefined : "Explore For You"}
        onAction={tab === "foryou" ? undefined : () => setTab("foryou")}
      />
    );
  }

  const header = (
    <View>
      <View style={styles.top}>
        <AppText variant="h2" style={styles.title}>Discover</AppText>
        <Pressable
          style={styles.bell}
          onPress={() => nav.navigate("Notifications")}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
        >
          <Ionicons name="notifications-outline" size={20} color={colors.ink} />
        </Pressable>
      </View>

      <View style={styles.tabs}>
        {TABS.map((item) => {
          const isActive = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
              style={[styles.tab, isActive && styles.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
            >
              {item.icon ? (
                <Icon name={item.icon} size={14} color={isActive ? colors.white : colors.inkSoft} />
              ) : null}
              <Text style={[styles.tabText, isActive && styles.tabTextActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <FlatList
        data={feed.posts}
        keyExtractor={(post) => post.id}
        renderItem={renderPost}
        ListHeaderComponent={header}
        ListEmptyComponent={renderEmpty()}
        ListFooterComponent={
          feed.isLoadingMore ? <ActivityIndicator style={styles.footerSpinner} color={colors.primary} /> : null
        }
        refreshControl={
          <RefreshControl
            refreshing={feed.isRefreshing}
            onRefresh={feed.refresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        onEndReached={feed.loadMore}
        onEndReachedThreshold={0.5}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        // Render only a few cards at a time so long feeds stay smooth.
        initialNumToRender={3}
        maxToRenderPerBatch={4}
        windowSize={7}
        removeClippedSubviews
      />

      <CommentsSheet
        post={commentsPost}
        onClose={() => setCommentsPost(null)}
        onCountChange={actions.changeCommentCount}
      />
      <PostMenu
        post={menuPost}
        onClose={() => setMenuPost(null)}
        onReport={actions.reportPost}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  listContent: {
    paddingBottom: 110,
  },
  top: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  title: {
    fontSize: 20,
  },
  bell: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  tabs: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 20,
    marginTop: 14,
    marginBottom: 16,
  },
  tab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
  },
  tabActive: {
    backgroundColor: colors.primary,
  },
  tabText: {
    ...fonts.bodyBold,
    fontSize: 13,
    color: colors.inkSoft,
  },
  tabTextActive: {
    color: colors.white,
  },
  footerSpinner: {
    marginVertical: 16,
  },
});
