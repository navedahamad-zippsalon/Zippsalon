import { useState, useMemo } from "react";
import { View, Pressable, Text, ScrollView, FlatList, Linking, StyleSheet, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { useQuery } from "@tanstack/react-query";
import { Screen } from "../../components/Screen";
import { AppText } from "../../components/AppText";
import { SectionHead } from "../../components/SectionHead";
import { SalonCard } from "../../components/SalonCard";
import { Thumb } from "../../components/Thumb";
import { Icon } from "../../components/Icon";
import { Skeleton, ErrorState, EmptyState } from "../../components/States";
import { CategoryRow } from "./CategoryRow";
import { SmartCard } from "./SmartCard";
import { HeroCarousel } from "./HeroCarousel";
import { StoriesRow } from "./StoriesRow";
import { StoryPreviewModal } from "./StoryPreviewModal";
import { OffersRow } from "./OffersRow";
import { salonsApi } from "../../api/salons";
import { notificationsApi } from "../../api/notifications";
import { useAuth } from "../../hooks/useAuth";
import { useWallet } from "../../hooks/useWallet";
import { money } from "../../utils/format";
import { useCoords } from "../../hooks/useCoords";
import { mockHero } from "./mock";
import { colors, gradients, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

function formatNextBooking(nextBooking) {
  if (!nextBooking) return null;
  const dateObj = nextBooking.bookingDate ? new Date(nextBooking.bookingDate) : null;
  const datePart = dateObj
    ? dateObj.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })
    : "";
  const timePart = dateObj
    ? dateObj.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
    : "";
  const serviceName =
    nextBooking.services?.map((s) => s.name).filter(Boolean).join(", ") || "Salon Visit";

  return {
    bookingId: nextBooking.id,
    salonId: nextBooking.salon?.id,
    salonName: nextBooking.salon?.name || "Zipp Salon",
    salonImage: nextBooking.salon?.image || null,
    serviceName,
    stylistName: nextBooking.staff?.name || null,
    status: nextBooking.bookingStatus || null,
    dateLabel: [datePart, timePart].filter(Boolean).join(" · "),
  };
}

export function HomeScreen() {
  const nav = useNavigation();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  // Location is optional on Home: without it we fall back to the user's saved city.
  const { coords, city: gpsCity, retry: requestLocation } = useCoords();
  const [activeStory, setActiveStory] = useState(null);

  const {
    data: homeData,
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["customer", "home", coords?.latitude ?? null, coords?.longitude ?? null],
    queryFn: () =>
      salonsApi.home(
        coords ? { lat: coords.latitude, lng: coords.longitude } : {}
      ),
  });

  const { data: notifications = [] } = useQuery({
    queryKey: ["customer", "notifications"],
    queryFn: notificationsApi.list,
  });

  const unreadNotificationsCount =
    homeData?.counts?.unreadNotifications ??
    notifications.filter((n) => n.unread).length;

  const firstName = homeData?.customer?.firstName || user?.firstName || "there";
  const city = gpsCity || homeData?.location?.city || user?.city || "Nearby";
  const { data: wallet } = useWallet();
  const walletBalance = wallet?.balance;
  const smartBooking = useMemo(
    () => formatNextBooking(homeData?.nextBooking),
    [homeData?.nextBooking]
  );

  const topRatedSalons = (homeData?.topRatedSalons || []).slice(0, 3);
  const nearbySalons = homeData?.nearbySalons || [];
  const categories = homeData?.categories || [];
  const heroSlides =
    homeData?.advertisements?.length > 0 ? homeData.advertisements : mockHero;

  const stylePosts = useMemo(() => {
    const allPosts = [...(homeData?.vendorPosts || []), ...(homeData?.staffPosts || [])];
    return allPosts.map((p) => ({
      id: p.id,
      salonId: p.salon?.id || p.salonId,
      imageUri: p.media?.[0]?.url || p.media?.[0]?.thumbnailUrl || null,
      name: p.caption || "Trending Look",
      by: p.staff?.user
        ? `${p.staff.user.firstName} · ${p.salon?.name || "Stylist"}`
        : p.salon?.name || "ZippSalon Partner",
      likes: p._count?.likes ?? 0,
    }));
  }, [homeData?.vendorPosts, homeData?.staffPosts]);

  const featuredCardWidth = Math.min(width - 56, 330);

  const handleHeroPress = (item) => {
    const salonId = item.salonId || item.salon?.id;
    if (salonId) {
      nav.navigate("Salon", { id: salonId });
      return;
    }
    if (item.actionType === "URL" && item.actionUrl) {
      Linking.openURL(item.actionUrl).catch(() => {});
      return;
    }
    nav.navigate("Search", { coords });
  };

  return (
    <View style={{ flex: 1 }}>
    <Screen refreshing={isRefetching} onRefresh={refetch}>
      {/* 1. Header: Location + Wallet Pill + Notifications */}
      <View style={styles.header}>
        <Pressable style={styles.loc} onPress={requestLocation}>
          <Ionicons name="location" size={14} color={colors.primary} />
          <Text style={styles.locText} numberOfLines={1}>
            {city} ▾
          </Text>
        </Pressable>

        <View style={styles.headerRight}>
          {walletBalance != null && Number(walletBalance) > 0 ? (
            <Pressable style={styles.walletPill} onPress={() => nav.navigate("Wallet")}>
              <Icon name="wallet" size={16} color="#8C5808" />
              <Text style={styles.walletText}>{money(walletBalance)}</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.bell} onPress={() => nav.navigate("Notifications")}>
            <Ionicons name="notifications-outline" size={20} color={colors.ink} />
            {unreadNotificationsCount > 0 ? <View style={styles.bellDot} /> : null}
          </Pressable>
        </View>
      </View>

      {/* Greeting */}
      <View style={{ paddingHorizontal: 20, paddingTop: 14 }}>
        <View style={styles.greetingRow}>
          <AppText variant="eyebrow">Hi {firstName}</AppText>
          <Icon name="sparkle" size={16} color={colors.gold} />
        </View>
        <AppText variant="h2" style={{ marginTop: 3 }}>
          Find your next look
        </AppText>
      </View>

      {/* 2. Search Pill */}
      <Pressable style={styles.search} onPress={() => nav.navigate("Search", { coords })}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <Text style={styles.searchPlaceholder}>Salons, services, stylists...</Text>
      </Pressable>

      {/* 3. Stories Strip (auto-collapses if empty) */}
      <StoriesRow
        vendorStories={homeData?.vendorStories}
        staffStories={homeData?.staffStories}
        onSelect={setActiveStory}
      />

      {/* 4. Dynamic Backend Categories */}
      <View style={{ marginTop: 16 }}>
        <CategoryRow
          categories={categories}
          loading={isLoading}
          onPick={(cat) =>
            nav.navigate("Search", {
              categoryId: cat.id,
              categoryName: cat.name,
              coords,
            })
          }
        />
      </View>

      {/* 6. Top 3 Rated Salons First (Hick's Law + Halo Effect) */}
      {isLoading || topRatedSalons.length > 0 ? (
        <>
          <SectionHead
            title="Top rated salons"
            subtitle="Premium partners loved by guests"
            action="View all"
            onAction={() => nav.navigate("Search", { mode: "topRated", coords })}
          />
          {isLoading ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
            >
              <Skeleton style={{ width: featuredCardWidth, height: 218, borderRadius: radius.lg }} />
              <Skeleton style={{ width: featuredCardWidth, height: 218, borderRadius: radius.lg }} />
            </ScrollView>
          ) : (
            <FlatList
              data={topRatedSalons}
              horizontal
              showsHorizontalScrollIndicator={false}
              keyExtractor={(s) => s.id}
              snapToInterval={featuredCardWidth + 14}
              snapToAlignment="start"
              decelerationRate="fast"
              contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
              renderItem={({ item }) => (
                <SalonCard
                  salon={item}
                  variant="featured"
                  cardWidth={featuredCardWidth}
                  onPress={() => nav.navigate("Salon", { id: item.id })}
                />
              )}
            />
          )}
        </>
      ) : null}

      {/* 7. Live Hero Ad Carousel */}
      <HeroCarousel slides={heroSlides} onPress={handleHeroPress} />

      {/* 8. Nearby Top Rated Salons */}
      <SectionHead
        title="Nearby top rated"
        subtitle={coords ? "Sorted by distance and guest rating" : "Popular salons near you"}
        action="View all"
        onAction={() => nav.navigate("Search", { mode: "nearby", coords })}
      />
      {isLoading ? (
        <View style={{ gap: 12, marginTop: 4 }}>
          <Skeleton style={{ height: 108, marginHorizontal: 20, borderRadius: radius.md }} />
          <Skeleton style={{ height: 108, marginHorizontal: 20, borderRadius: radius.md }} />
        </View>
      ) : isError ? (
        <ErrorState onRetry={refetch} />
      ) : nearbySalons.length > 0 ? (
        nearbySalons.slice(0, 6).map((s) => (
          <SalonCard
            key={s.id}
            salon={s}
            onPress={() => nav.navigate("Salon", { id: s.id })}
          />
        ))
      ) : (
        <EmptyState
          icon="pin"
          title="No salons nearby"
          message="We couldn't find any salons in your immediate area."
          actionLabel="Explore all salons"
          onAction={() => nav.navigate("Search", { coords })}
        />
      )}

      {/* 9. AI Style Spotlight */}
      <Pressable
        onPress={() => nav.navigate("AI")}
        style={({ pressed }) => [
          { marginHorizontal: 20, marginTop: 10 },
          pressed && { opacity: 0.92, transform: [{ scale: 0.985 }] },
        ]}
      >
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.ai}>
          <Icon name="sparkle" size={28} color={colors.white} />
          <View style={{ flex: 1 }}>
            <Text style={styles.aiTitle}>Not sure what style suits you?</Text>
            <Text style={styles.aiSub}>Snap a photo. AI matches your face shape to a look in 10 seconds</Text>
          </View>
          <Text style={{ color: colors.white, fontSize: 20 }}>›</Text>
        </LinearGradient>
      </Pressable>

      {/* Live Offers & Referral */}
      <SectionHead title="Offers & rewards" action="See all" onAction={() => nav.navigate("Offers")} />
      <OffersRow offers={homeData?.offers || []} onInvite={() => nav.navigate("Referral")} />

      {/* 10. Trending Transformations */}
      {stylePosts.length > 0 || isLoading ? (
        <>
          <SectionHead title="Trending transformations" action="See all" onAction={() => nav.navigate("Discover")} />
          {isLoading ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
            >
              <Skeleton style={{ width: 150, height: 196, borderRadius: 16 }} />
              <Skeleton style={{ width: 150, height: 196, borderRadius: 16 }} />
              <Skeleton style={{ width: 150, height: 196, borderRadius: 16 }} />
            </ScrollView>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
            >
              {stylePosts.map((post, i) => (
                <Pressable
                  key={post.id}
                  onPress={() => post.salonId && nav.navigate("Salon", { id: post.salonId })}
                  style={({ pressed }) => [
                    styles.styleCard,
                    pressed && { opacity: 0.88, transform: [{ scale: 0.97 }] },
                  ]}
                >
                  <View style={styles.styleThumbWrap}>
                    <Thumb uri={post.imageUri} seed={post.id || i} style={styles.styleThumb} />
                    <LinearGradient
                      colors={["transparent", "rgba(36, 18, 32, 0.82)"]}
                      style={styles.styleScrim}
                    />
                    <View style={styles.likePill}>
                      <Icon name="heart" size={12} color={colors.white} weight="fill" />
                      <Text style={styles.likeText}>{post.likes}</Text>
                    </View>
                    <View style={styles.styleOverlayText}>
                      <Text style={styles.styleName} numberOfLines={2}>
                        {post.name}
                      </Text>
                      <Text style={styles.styleBy} numberOfLines={1}>
                        {post.by}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </>
      ) : null}

      <StoryPreviewModal
        story={activeStory}
        onClose={() => setActiveStory(null)}
        onVisitSalon={(salonId) => nav.navigate("Salon", { id: salonId })}
      />
    </Screen>

      {/* Booking card pinned at the bottom (outside the scroll) */}
      <SmartCard
        upcoming={smartBooking}
        onReminder={() =>
          smartBooking?.bookingId
            ? nav.navigate("BookingDetail", { bookingId: smartBooking.bookingId })
            : nav.navigate("Bookings")
        }
        onRebook={() => nav.navigate("Search", { coords })}
        onFirst={() => nav.navigate("Search", { coords })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  loc: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surface,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    maxWidth: 180,
  },
  locText: { ...fonts.bodyBold, fontSize: 13, color: colors.ink },
  walletPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.goldTint,
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: "rgba(215, 154, 59, 0.3)",
  },
  walletText: { ...fonts.bodyBold, fontSize: 12, color: "#8C5808" },
  bell: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.card,
  },
  bellDot: {
    position: "absolute",
    top: 9,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.rose,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.pill,
    paddingVertical: 13,
    paddingHorizontal: 16,
    marginHorizontal: 20,
    marginTop: 14,
    ...shadow.card,
  },
  searchPlaceholder: { ...fonts.body, color: colors.muted, fontSize: 14 },
  ai: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.md },
  aiTitle: { ...fonts.heavy, fontSize: 13.5, color: colors.white },
  aiSub: { ...fonts.body, fontSize: 11.5, color: colors.onDark, marginTop: 2 },
  styleCard: { width: 152 },
  styleThumbWrap: { width: 152, height: 198, borderRadius: 16, overflow: "hidden", position: "relative" },
  styleThumb: { width: "100%", height: "100%" },
  styleScrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: 96 },
  styleOverlayText: { position: "absolute", left: 10, right: 10, bottom: 10, gap: 2 },
  styleName: { ...fonts.heavy, fontSize: 12.5, color: colors.white },
  styleBy: { ...fonts.body, fontSize: 10.5, color: "rgba(255,255,255,0.8)" },
  greetingRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  likePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    position: "absolute",
    top: 10,
    left: 10,
    backgroundColor: colors.overlay,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 999,
  },
  likeText: { color: colors.white, fontSize: 10.5, ...fonts.bodyBold },
});
