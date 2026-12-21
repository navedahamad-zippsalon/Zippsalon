import { useState } from "react";
import { View, ScrollView, Pressable, Text, Linking, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { AppText } from "../../components/AppText";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Badge } from "../../components/Badge";
import { TabRow } from "../../components/TabRow";
import { Thumb } from "../../components/Thumb";
import { useToast } from "../../components/Toast";
import { Skeleton, ErrorState } from "../../components/States";
import { salonsApi } from "../../api/salons";
import { api } from "../../api/client";
import { Chip } from "../../components/Chip";
import { ServiceReviewsSheet } from "../../components/reviews/ServiceReviewsSheet";
import { Icon } from "../../components/Icon";
import { RatingSummary } from "../../components/reviews/RatingSummary";
import { ReviewCard } from "../../components/reviews/ReviewCard";
import { ratingsFromDistribution, reviewDate } from "../../components/reviews/reviewHelpers";
import { reviewsApi } from "../../api/reviews";
import { colors, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";
import { money, minutesToText } from "../../utils/format";

export function SalonScreen() {
  const nav = useNavigation();
  const { params } = useRoute();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const salonId = params?.id;

  const [tab, setTab] = useState("services"); // services | reviews | gallery | about
  const [fav, setFav] = useState(false);
  const [reviewFilter, setReviewFilter] = useState(0); // 0 = all, otherwise a star count
  const [selectedServices, setSelectedServices] = useState([]);
  const [reviewService, setReviewService] = useState(null); // service whose reviews are open
  const [serviceFilter, setServiceFilter] = useState(null); // service id, or null for all reviews

  // Fetch real salon details from backend
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["salon", salonId],
    queryFn: () => salonsApi.byId(salonId),
    enabled: Boolean(salonId),
  });

  const salon = data?.salon;

  // Salon and service reviews together, with an average rating for each service
  const { data: reviewData } = useQuery({
    queryKey: ["salonReviews", salonId],
    queryFn: () => reviewsApi.forSalon(salonId),
    enabled: Boolean(salonId),
  });
  const serviceRatings = reviewData?.summary?.serviceRatings || [];
  const ratingByServiceId = Object.fromEntries(serviceRatings.map((r) => [r.serviceId, r]));

  const toggleFav = async () => {
    const next = !fav;
    setFav(next);
    toast(next ? "Saved to favourites" : "Removed from favourites");
    try {
      if (next) {
        await api.post(`/customer/favorites/${salonId}`);
      } else {
        await api.delete(`/customer/favorites/${salonId}`);
      }
    } catch {
      // Revert if API call fails
      setFav(!next);
    }
  };

  const call = () => {
    if (salon?.phone) Linking.openURL(`tel:${salon.phone}`);
  };

  const directions = () => {
    const query = salon?.address?.line1 ? `${salon?.address?.line1}, ${salon?.address?.city || ""}` : salon?.city || salon?.name;
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`);
  };

  // Group services & packages
  const rawServices = data?.services || [];
  const rawPackages = (data?.packages || []).map((p) => ({
    id: p.id,
    name: p.name,
    minutes: p.duration || 60,
    price: Number(p.price || 0),
    category: "Packages",
    isPackage: true,
  }));

  const allServices = [
    ...rawServices.map((s) => ({
      id: s.id,
      name: s.name,
      minutes: s.baseDuration || 30,
      price: Number(s.basePrice || 0),
      category: s.category?.name || "Services",
      isPackage: false,
    })),
    ...rawPackages,
  ];

  const groups = allServices.reduce((acc, s) => {
    (acc[s.category] = acc[s.category] || []).push(s);
    return acc;
  }, {});

  // Toggle service selection in cart
  const toggleService = (svc) => {
    setSelectedServices((prev) => {
      const exists = prev.some((item) => item.id === svc.id);
      if (exists) {
        return prev.filter((item) => item.id !== svc.id);
      }
      return [...prev, svc];
    });
  };

  // Navigate to booking
  const book = (servicesToBook) => {
    const list = servicesToBook || (selectedServices.length > 0 ? selectedServices : allServices.length > 0 ? [allServices[0]] : []);
    if (!list.length) {
      toast("Please select at least one service to book");
      return;
    }
    nav.navigate("Booking", {
      salonId,
      salon,
      services: list,
      staff: data?.staff || [],
    });
  };

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: 20, paddingTop: insets.top + 20, gap: 14 }}>
        <Skeleton style={{ height: 200, borderRadius: 20 }} />
        <Skeleton style={{ height: 30, width: "60%", borderRadius: 8 }} />
        <Skeleton style={{ height: 20, width: "40%", borderRadius: 6 }} />
        <Skeleton style={{ height: 100, borderRadius: 16, marginTop: 10 }} />
      </View>
    );
  }

  if (isError || !salon) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: "center" }}>
        <ErrorState title="Couldn't load salon" message="We were unable to load details for this salon. Please try again." onRetry={refetch} />
      </View>
    );
  }

  // Format offers, reviews, gallery, about
  const offers = (data?.offers || []).map((o) => (o.code ? `${o.code} - ${o.description || "Special Discount"}` : o.title || "Special Offer"));

  const reviewsList = (reviewData?.reviews || []).map((r) => ({
    id: r.id,
    stars: r.rating || 0,
    text: r.reviewText || r.comment,
    when: reviewDate(r.createdAt),
    staff: r.staff?.name,
    serviceId: r.service?.id,
    serviceName: r.reviewType === "SERVICE" ? r.service?.name : null,
  }));
  const shownReviews = reviewsList
    .filter((r) => !reviewFilter || r.stars === reviewFilter)
    .filter((r) => !serviceFilter || r.serviceId === serviceFilter);
  const salonStars = ratingsFromDistribution(reviewData?.summary?.ratingDistribution);

  const galleryImages = (data?.gallery || salon.images || []).map((img) => img.url || img);
  const addressText = salon.address?.line1 ? `${salon.address.line1}, ${salon.address.city || ""}` : salon.city || "City Center";
  const ratingText = salon.rating ? Number(salon.rating).toFixed(1) : "4.8";
  const reviewCount = salon.reviewCount ?? reviewsList.length ?? 0;
  const isOpen = salon.isOpen ?? salon.isActive ?? true;

  const amenities = ["Air conditioned", "Card & UPI accepted", "Sanitized tools", "WiFi", "Parking"];
  const brands = ["L'Oréal Professionnel", "Matrix", "Schwarzkopf", "OPI"];

  const totalSelectedPrice = selectedServices.reduce((sum, s) => sum + (s.price || 0), 0);
  const totalSelectedMinutes = selectedServices.reduce((sum, s) => sum + (s.minutes || 30), 0);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: selectedServices.length > 0 ? 100 + insets.bottom : 40 }}>
        {/* Cover Image Header */}
        <View>
          <Thumb uri={salon.coverImage || salon.logo || galleryImages[0]} seed={Number(salonId) || 0} style={{ height: 190 + insets.top, width: "100%" }} />
          <Pressable style={[styles.round, { top: insets.top + 12, left: 16 }]} onPress={() => nav.goBack()}>
            <Ionicons name="chevron-back" size={20} color={colors.ink} />
          </Pressable>
          <Pressable style={[styles.round, { top: insets.top + 12, right: 16 }]} onPress={toggleFav}>
            <Ionicons name={fav ? "heart" : "heart-outline"} size={20} color={fav ? colors.rose : colors.ink} />
          </Pressable>
        </View>

        {/* Salon Metadata */}
        <View style={{ paddingHorizontal: 20, marginTop: 16 }}>
          <AppText variant="h2">{salon.name}</AppText>
          <View style={styles.metaRow}>
            <Icon name="favorite" size={15} color={colors.gold} weight="fill" />
            <Text style={styles.metaText}>
              {ratingText} ({reviewCount} reviews) · {salon.avgPrice ? `₹${salon.avgPrice}` : "₹₹"}
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Icon name="pin" size={15} color={colors.muted} />
            <Text style={[styles.metaText, { color: colors.muted }]}>
              {addressText} · <Text style={{ color: isOpen ? colors.success : colors.muted, ...fonts.bodyBold }}>{isOpen ? "Open now" : "Closed"}</Text>
            </Text>
          </View>

          {/* Action Buttons */}
          <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
            <Button title={selectedServices.length > 0 ? `Book Selected (${selectedServices.length})` : "Book Now"} onPress={() => book()} style={{ flex: 1 }} />
            {salon.phone ? (
              <Pressable style={styles.actionIconButton} onPress={call} accessibilityLabel="Call salon">
                <Ionicons name="call-outline" size={19} color={colors.ink} />
              </Pressable>
            ) : null}
            <Pressable style={styles.actionIconButton} onPress={directions} accessibilityLabel="Salon directions">
              <Ionicons name="navigate-outline" size={19} color={colors.ink} />
            </Pressable>
          </View>

          {/* Current Offers */}
          {offers.length > 0 ? (
            <Card style={{ marginTop: 16, padding: 14 }}>
              <AppText variant="eyebrow" style={{ marginBottom: 8 }}>
                Current offers
              </AppText>
              {offers.map((o) => (
                <View key={o} style={styles.listRow}>
                  <Icon name="tag" size={16} color={colors.gold} />
                  <Text style={styles.offer}>{o}</Text>
                </View>
              ))}
            </Card>
          ) : null}
        </View>

        {/* Tabs: Services | Reviews | Gallery | About */}
        <TabRow
          value={tab}
          onChange={setTab}
          items={[
            { key: "services", label: "Services" },
            { key: "reviews", label: "Reviews" },
            { key: "gallery", label: "Gallery" },
            { key: "about", label: "About" },
          ]}
        />

        <View style={{ paddingHorizontal: 20, paddingTop: 6 }}>
          {/* Services Tab */}
          {tab === "services" &&
            (Object.keys(groups).length > 0 ? (
              Object.entries(groups).map(([cat, list]) => (
                <View key={cat}>
                  <AppText variant="eyebrow" style={{ marginTop: 18, marginBottom: 2 }}>
                    {cat === "Packages" ? "Packages · save 10-20%" : cat}
                  </AppText>
                  {list.map((s, i) => {
                    const isSelected = selectedServices.some((item) => item.id === s.id);
                    return (
                      <View key={s.id} style={[styles.svc, i === list.length - 1 && { borderBottomWidth: 0 }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.svcName}>{s.name}</Text>
                          <Text style={styles.svcMeta}>{minutesToText(s.minutes)}</Text>
                          {ratingByServiceId[s.id] ? (
                            <Pressable onPress={() => setReviewService(s)} hitSlop={8} style={styles.reviewsLink}>
                              <Icon name="favorite" size={13} color={colors.gold} weight="fill" />
                              <Text style={styles.reviewsLinkText}>
                                {Number(ratingByServiceId[s.id].averageRating).toFixed(1)} ({ratingByServiceId[s.id].totalReviews}) · Reviews
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                        <Text style={styles.price}>{money(s.price)}</Text>
                        <Button title={isSelected ? "Added" : "+ Add"} icon={isSelected ? <Icon name="check" size={14} color={colors.white} weight="bold" /> : null} variant={isSelected ? "primary" : "outline"} size="sm" onPress={() => toggleService(s)} style={{ minWidth: 80 }} />
                      </View>
                    );
                  })}
                </View>
              ))
            ) : (
              <View style={{ paddingVertical: 30, alignItems: "center" }}>
                <Text style={{ ...fonts.body, color: colors.muted }}>No services listed yet.</Text>
              </View>
            ))}

          {/* Reviews Tab */}
          {tab === "reviews" &&
            (reviewsList.length > 0 ? (
              <View>
                <RatingSummary ratings={salonStars.length ? salonStars : reviewsList.map((r) => r.stars)} />

                {serviceRatings.length > 0 ? (
                  <>
                    <AppText variant="eyebrow" style={{ marginTop: 18 }}>Reviews by service</AppText>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 10 }}>
                      <Chip label="All services" on={serviceFilter === null} onPress={() => setServiceFilter(null)} />
                      {serviceRatings.map((r) => (
                        <Chip
                          key={r.serviceId}
                          label={`${r.serviceName} · ${Number(r.averageRating).toFixed(1)} (${r.totalReviews})`}
                          on={serviceFilter === r.serviceId}
                          onPress={() => setServiceFilter(r.serviceId)}
                        />
                      ))}
                    </ScrollView>
                  </>
                ) : null}

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 16 }}>
                  <Chip label="All" on={reviewFilter === 0} onPress={() => setReviewFilter(0)} />
                  {[5, 4, 3, 2, 1].map((n) => (
                    <Chip key={n} label={String(n)} icon={<Icon name="favorite" size={13} color={colors.gold} weight="fill" />} on={reviewFilter === n} onPress={() => setReviewFilter(n)} />
                  ))}
                </ScrollView>

                {shownReviews.length > 0 ? (
                  shownReviews.map((r) => (
                    <ReviewCard key={r.id} name="Verified customer" rating={r.stars} text={r.text} date={r.when} staff={r.staff} serviceName={r.serviceName} />
                  ))
                ) : (
                  <Text style={{ ...fonts.body, color: colors.muted, textAlign: "center", paddingVertical: 30 }}>
                    No reviews match these filters.
                  </Text>
                )}
              </View>
            ) : (
              <View style={{ paddingVertical: 30, alignItems: "center" }}>
                <Text style={{ ...fonts.body, color: colors.muted }}>No reviews yet. Be the first to review!</Text>
              </View>
            ))}

          {/* Gallery Tab */}
          {tab === "gallery" && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
              {galleryImages.length > 0
                ? galleryImages.map((uri, i) => <Thumb key={i} uri={typeof uri === "string" ? uri : uri?.url} seed={i} style={{ width: "31.5%", height: 100, borderRadius: radius.sm }} />)
                : [0, 1, 2].map((i) => <Thumb key={i} seed={i} style={{ width: "31.5%", height: 100, borderRadius: radius.sm }} />)}
            </View>
          )}

          {/* About Tab */}
          {tab === "about" && (
            <View style={{ marginTop: 12 }}>
              <Text style={styles.review}>{salon.description || "Established salon offering professional hair, beauty, and wellness services with certified experts."}</Text>
              <AppText variant="eyebrow" style={{ marginTop: 16, marginBottom: 8 }}>
                Brands used in this salon
              </AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {brands.map((b) => (
                  <Badge key={b} label={b} />
                ))}
              </View>
              <AppText variant="eyebrow" style={{ marginTop: 16, marginBottom: 8 }}>
                Amenities
              </AppText>
              {amenities.map((a) => (
                <View key={a} style={styles.listRow}>
                  <Icon name="check" size={16} color={colors.success} weight="bold" />
                  <Text style={styles.review}>{a}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Floating Bottom Cart Tray for multi-service booking */}
      {selectedServices.length > 0 && (
        <View style={[styles.cartTray, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={{ flex: 1 }}>
            <AppText variant="h3" style={{ fontSize: 16, color: colors.ink }}>
              {selectedServices.length} {selectedServices.length === 1 ? "service" : "services"} · {money(totalSelectedPrice)}
            </AppText>
            <Text style={styles.svcMeta}>{minutesToText(totalSelectedMinutes)} approx duration</Text>
          </View>
          <Button title="Continue →" size="md" onPress={() => book(selectedServices)} style={{ paddingHorizontal: 22 }} />
        </View>
      )}

      <ServiceReviewsSheet
        visible={Boolean(reviewService)}
        service={reviewService}
        onClose={() => setReviewService(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  round: { position: "absolute", width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.92)", alignItems: "center", justifyContent: "center", ...shadow.card },
  meta: { ...fonts.body, fontSize: 12.5, color: colors.inkSoft, marginTop: 6 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  metaText: { flex: 1, ...fonts.body, fontSize: 12.5, color: colors.inkSoft },
  listRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  offer: { ...fonts.body, fontSize: 12.5, lineHeight: 24, color: colors.ink },
  svc: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  svcName: { ...fonts.heavy, fontSize: 14, color: colors.ink },
  svcMeta: { ...fonts.body, fontSize: 12, color: colors.muted, marginTop: 2 },
  reviewsLink: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6, alignSelf: "flex-start" },
  reviewsLinkText: { ...fonts.bodyBold, fontSize: 12, color: colors.primary },
  price: { ...fonts.monoBold, fontSize: 13, color: colors.ink },
  review: { ...fonts.body, fontSize: 12.5, lineHeight: 20, color: colors.inkSoft },
  actionIconButton: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  cartTray: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: 20,
    paddingTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    ...shadow.card,
  },
});
