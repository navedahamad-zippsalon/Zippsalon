import { useMemo, useState } from "react";
import { View, Text, ScrollView, Platform, StyleSheet } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../components/Screen";
import { TopBar } from "../../components/TopBar";
import { Card } from "../../components/Card";
import { Chip } from "../../components/Chip";
import { CouponCard } from "../../components/CouponCard";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import { useToast } from "../../components/Toast";
import { commerceApi } from "../../api/commerce";
import { colors, radius } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

const FILTERS = [
  { key: "ALL", label: "All Offers" },
  { key: "PERCENTAGE", label: "% Off" },
  { key: "FLAT", label: "Flat Off" },
];

function OffersSkeleton() {
  return (
    <View style={styles.body}>
      <View style={styles.filterRow}>
        <Skeleton width={88} height={34} borderRadius={radius.pill} />
        <Skeleton width={70} height={34} borderRadius={radius.pill} />
        <Skeleton width={78} height={34} borderRadius={radius.pill} />
      </View>
      {[0, 1, 2].map((idx) => (
        <Skeleton key={idx} width="100%" height={130} borderRadius={radius.md} style={{ marginBottom: 12 }} />
      ))}
    </View>
  );
}

export function OffersScreen() {
  const nav = useNavigation();
  const toast = useToast();
  const [filter, setFilter] = useState("ALL");

  const couponsQuery = useQuery({
    queryKey: ["customer", "coupons"],
    queryFn: () => commerceApi.getCoupons(),
  });

  const adsQuery = useQuery({
    queryKey: ["customer", "advertisements"],
    queryFn: commerceApi.getAdvertisements,
  });

  const isLoading = couponsQuery.isLoading;
  const isError = couponsQuery.isError && adsQuery.isError;
  const isRefetching = couponsQuery.isRefetching || adsQuery.isRefetching;

  const refetchAll = () => {
    couponsQuery.refetch();
    adsQuery.refetch();
  };

  const advertisements = adsQuery.data || [];

  const filteredCoupons = useMemo(() => {
    const list = couponsQuery.data || [];
    if (filter === "ALL") return list;
    return list.filter((c) => {
      const isPercent = String(c?.discountType || "").toUpperCase() === "PERCENTAGE";
      return filter === "PERCENTAGE" ? isPercent : !isPercent;
    });
  }, [couponsQuery.data, filter]);

  const handleCopy = async (code) => {
    if (!code) return;
    await Clipboard.setStringAsync(String(code));
    if (Platform.OS !== "web") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    toast(`Copied code ${code}`, "success");
  };

  return (
    <Screen refreshing={isRefetching} onRefresh={refetchAll}>
      <TopBar title="Offers & Deals" />

      {isLoading ? (
        <OffersSkeleton />
      ) : isError ? (
        <ErrorState
          title="Couldn't load offers"
          message="Please check your connection and try again."
          onRetry={refetchAll}
        />
      ) : (
        <View style={styles.body}>
          {/* Featured Advertisements */}
          {advertisements.length > 0 ? (
            <View style={styles.adsSection}>
              <Text style={styles.sectionTitle}>Featured Deals</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.adsList}
              >
                {advertisements.map((ad) => {
                  const targetSalonId = ad?.salonId || ad?.salon?.id;
                  return (
                    <Card
                      key={ad.id}
                      onPress={
                        targetSalonId ? () => nav.navigate("Salon", { id: targetSalonId }) : undefined
                      }
                      style={styles.adCard}
                    >
                      {ad.imageUrl ? (
                        <Image source={{ uri: ad.imageUrl }} style={styles.adImage} contentFit="cover" />
                      ) : (
                        <View style={styles.adImagePlaceholder}>
                          <Ionicons name="sparkles" size={24} color={colors.primary} />
                        </View>
                      )}
                      <View style={styles.adContent}>
                        <Text style={styles.adTitle} numberOfLines={1}>
                          {ad.title || ad.salon?.name || "Featured Salon Offer"}
                        </Text>
                        <Text style={styles.adSub} numberOfLines={2}>
                          {ad.subtitle || ad.description || ad.service?.name || "Tap to explore"}
                        </Text>
                      </View>
                    </Card>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* Coupon Filters */}
          <Text style={styles.sectionTitle}>Promo Codes</Text>
          <View style={styles.filterRow}>
            {FILTERS.map((f) => (
              <Chip
                key={f.key}
                label={f.label}
                on={filter === f.key}
                onPress={() => setFilter(f.key)}
              />
            ))}
          </View>

          {/* Coupons List */}
          {filteredCoupons.length === 0 ? (
            <EmptyState
              icon="tag"
              title="No active offers"
              message={
                filter === "ALL"
                  ? "Check back soon for new salon discounts and promo codes."
                  : "Try switching filters to see other available offers."
              }
              actionLabel={filter !== "ALL" ? "Show All" : undefined}
              onAction={filter !== "ALL" ? () => setFilter("ALL") : undefined}
            />
          ) : (
            <View style={styles.couponsList}>
              {filteredCoupons.map((coupon) => (
                <CouponCard key={coupon.id || coupon.code} coupon={coupon} onCopy={handleCopy} />
              ))}
            </View>
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  adsSection: {
    marginBottom: 18,
  },
  sectionTitle: {
    ...fonts.headingBold,
    fontSize: 18,
    color: colors.ink,
    marginBottom: 10,
  },
  adsList: {
    gap: 12,
    paddingRight: 10,
  },
  adCard: {
    width: 230,
    overflow: "hidden",
  },
  adImage: {
    width: "100%",
    height: 112,
    backgroundColor: colors.surface2,
  },
  adImagePlaceholder: {
    width: "100%",
    height: 112,
    backgroundColor: colors.primaryTint,
    alignItems: "center",
    justifyContent: "center",
  },
  adContent: {
    padding: 12,
  },
  adTitle: {
    ...fonts.bodyBold,
    fontSize: 13.5,
    color: colors.ink,
  },
  adSub: {
    ...fonts.body,
    fontSize: 12,
    color: colors.muted,
    marginTop: 3,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  couponsList: {
    gap: 12,
  },
});
