import { useState } from "react";
import { View, Text, Modal, Pressable, Linking, StyleSheet } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Screen } from "../../components/Screen";
import { TopBar } from "../../components/TopBar";
import { Card } from "../../components/Card";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { StarRow } from "../../components/StarRating";
import { BillSummary } from "../../components/BillSummary";
import { WriteReviewSheet } from "../../components/reviews/WriteReviewSheet";
import { AppText } from "../../components/AppText";
import { Skeleton } from "../../components/States";
import { useToast } from "../../components/Toast";
import { bookingsApi } from "../../api/bookings";
import { reviewsApi } from "../../api/reviews";
import { errorMessage } from "../../api/client";
import { usePayBooking } from "../../hooks/usePayBooking";
import { normalizeBooking } from "../../utils/bookingNormalizer";
import { colors, gradients, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";
import { money } from "../../utils/format";

const CANCEL_REASONS = [
  "Change of plans",
  "Found another salon",
  "Booked by mistake",
  "Other",
];

function DetailRow({ label, value }) {
  return (
    <View style={styles.row}>
      <Text style={styles.l}>{label}</Text>
      <Text style={styles.r}>{value}</Text>
    </View>
  );
}

export function BookingDetailScreen() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  const { params } = useRoute();
  const toast = useToast();
  const qc = useQueryClient();

  const id = params?.bookingId || params?.id;
  const initialBooking = params?.booking;
  const isNew = Boolean(params?.isNew);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState(CANCEL_REASONS[0]);
  const [rateOpen, setRateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submittedRating, setSubmittedRating] = useState(null);
  const { pay, paying } = usePayBooking();

  const { data: fetchedBooking, isLoading } = useQuery({
    queryKey: ["booking", id],
    queryFn: () => bookingsApi.byId(id),
    enabled: Boolean(id),
  });

  const b = normalizeBooking(fetchedBooking || initialBooking);

  // Per-service review status (only for completed visits)
  const eligibility = useQuery({
    queryKey: ["reviewEligibility", b?.id],
    queryFn: () => reviewsApi.eligibility(b.id),
    enabled: b?.status === "completed",
  });
  const serviceReviews = (eligibility.data?.serviceReviews || []).filter((s) => s.eligible || s.submitted);
  const servicesWaiting = serviceReviews.filter((s) => !s.submitted).length;

  const handleBack = () => {
    if (isNew) {
      nav.reset({ index: 0, routes: [{ name: "Tabs" }] });
    } else {
      nav.goBack();
    }
  };

  if (isLoading && !b) {
    return (
      <Screen>
        <TopBar title="Booking" onBack={handleBack} />
        <View style={{ padding: 20, gap: 14 }}>
          <Skeleton style={{ height: 180, borderRadius: 16 }} />
          <Skeleton style={{ height: 48, borderRadius: 12 }} />
        </View>
      </Screen>
    );
  }

  if (!b) return null;

  const currentRating = submittedRating ?? b.rating;
  const isUpcoming = b.status === "confirmed" || b.status === "pending";
  const isPast = b.status === "completed";

  const openDirections = () => {
    const query =
      b.salonLocation?.latitude && b.salonLocation?.longitude
        ? `${b.salonLocation.latitude},${b.salonLocation.longitude}`
        : encodeURIComponent(b.salonAddress || b.salon);
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`);
  };

  const callSalon = () => {
    if (!b.salonPhone) {
      toast("Salon contact number not available");
      return;
    }
    Linking.openURL(`tel:${b.salonPhone}`);
  };

  const doCancel = async () => {
    setBusy(true);
    try {
      await bookingsApi.cancel(b.id, reason);
      qc.invalidateQueries({ queryKey: ["bookings"] });
      qc.invalidateQueries({ queryKey: ["booking", b.id] });
      toast("Booking cancelled. Any refund goes to ZippCash.");
      setCancelOpen(false);
      handleBack();
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const doPay = async () => {
    const result = await pay({ bookingId: b.id, salonName: b.salon });
    if (result.status === "PAID") toast("Payment successful");
    if (result.status === "CANCELLED") toast("Payment cancelled");
    if (result.status === "FAILED") toast(result.message || "Payment failed. Please try again.");
    if (result.status === "PENDING") toast("Payment received. We are confirming it.");
  };

  return (
    <Screen>
      <TopBar title={isNew ? "Booking Confirmed" : "Booking"} onBack={handleBack} />

      <LinearGradient colors={gradients.luxe} style={styles.hero}>
        <Text style={styles.heroEyebrow}>BOOKING #{b.code}</Text>
        <Text style={styles.heroSalon}>{b.salon}</Text>
        <View style={styles.heroLine} />
        <Text style={styles.heroWhen}>{b.dateLabel}</Text>
      </LinearGradient>

      <Card style={styles.detailCard}>
        {b.customerName ? <DetailRow label="Booked by" value={b.customerName} /> : null}
        <DetailRow label="Service" value={b.services} />
        <DetailRow label="Stylist" value={b.stylist} />
      </Card>

      <View style={styles.section}>
        <AppText variant="eyebrow" style={{ marginBottom: 10 }}>Bill</AppText>
        <BillSummary
          subtotal={b.subtotal}
          discount={b.discount}
          cgst={b.cgst}
          sgst={b.sgst}
          igst={b.igst}
          gst={b.gst}
          total={b.price}
          paid={b.paid}
        />
      </View>

      {serviceReviews.length > 0 ? (
        <View style={styles.section}>
          <AppText variant="eyebrow" style={{ marginBottom: 10 }}>Your service ratings</AppText>
          <Card style={styles.detailCard}>
            {serviceReviews.map((service) => (
              <View key={`${service.bookingServiceId}:${service.serviceId}`} style={styles.serviceRow}>
                <Text style={styles.serviceName} numberOfLines={1}>{service.serviceName}</Text>
                {service.submitted ? (
                  <StarRow value={service.review?.rating || 0} size={12} gap={2} />
                ) : (
                  <Pressable onPress={() => setRateOpen(true)} hitSlop={8}>
                    <Text style={styles.serviceRate}>Rate</Text>
                  </Pressable>
                )}
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      <View style={{ paddingHorizontal: 20, gap: 10, marginTop: 8 }}>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button
            title="Directions"
            icon={<Icon name="directions" size={16} color={colors.ink} />}
            variant="ghost"
            style={{ flex: 1 }}
            onPress={openDirections}
          />
          <Button
            title="Call salon"
            icon={<Icon name="call" size={16} color={colors.ink} />}
            variant="ghost"
            style={{ flex: 1 }}
            onPress={callSalon}
          />
        </View>

        {isUpcoming && !b.paid && b.price > 0 && (
          <Button
            title={`Pay ${money(b.price)} now`}
            block
            loading={paying}
            onPress={doPay}
          />
        )}

        {isUpcoming && (
          <Button
            title="Cancel booking"
            variant="ghost"
            block
            onPress={() => setCancelOpen(true)}
          />
        )}

        {isPast && !currentRating && (
          <Button
            title="Rate your visit"
            block
            onPress={() => setRateOpen(true)}
          />
        )}

        {isPast && currentRating && servicesWaiting > 0 ? (
          <Button
            title={`Rate your ${servicesWaiting} service${servicesWaiting > 1 ? "s" : ""}`}
            block
            onPress={() => setRateOpen(true)}
          />
        ) : null}

        {isPast && currentRating ? (
          <Button
            title={`You rated ${currentRating} out of 5 · See my reviews`}
            variant="ghost"
            block
            onPress={() => nav.navigate("MyReviews")}
          />
        ) : null}

        {isPast && b.salonId && (
          <Button
            title="Rebook"
            variant="outline"
            block
            onPress={() => nav.navigate("Salon", { id: b.salonId })}
          />
        )}

        {isNew && (
          <Button
            title="Back to Home"
            variant="outline"
            block
            onPress={handleBack}
          />
        )}
      </View>

      <Modal
        visible={cancelOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCancelOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 34) }]}>
            <AppText variant="h3" style={{ marginBottom: 4 }}>
              Cancel this booking?
            </AppText>
            <Text style={styles.l}>
              Refunds go to ZippCash instantly.
            </Text>
            {CANCEL_REASONS.map((r) => (
              <Pressable key={r} onPress={() => setReason(r)} style={styles.reason}>
                <View style={[styles.radio, reason === r && { borderColor: colors.primary }]}>
                  {reason === r ? <View style={styles.dot} /> : null}
                </View>
                <Text style={styles.r}>{r}</Text>
              </Pressable>
            ))}
            <Button
              title="Yes, cancel booking"
              block
              loading={busy}
              onPress={doCancel}
              style={{ marginTop: 12 }}
            />
            <Button
              title="Keep booking"
              variant="ghost"
              block
              onPress={() => setCancelOpen(false)}
              style={{ marginTop: 8 }}
            />
          </View>
        </View>
      </Modal>

      {rateOpen ? (
        <WriteReviewSheet
          visible
          booking={b}
          onClose={() => setRateOpen(false)}
          onDone={setSubmittedRating}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    margin: 20,
    marginBottom: 14,
    padding: 24,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.goldLine,
    ...shadow.pop,
  },
  heroEyebrow: { ...fonts.bodyBold, fontSize: 11, letterSpacing: 2.4, color: colors.gold },
  heroSalon: { ...fonts.serif, fontSize: 28, lineHeight: 36, color: colors.white, marginTop: 10 },
  heroLine: { height: 1, backgroundColor: colors.goldLine, marginVertical: 16, width: 60 },
  heroWhen: { ...fonts.body, fontSize: 14, color: colors.onDark },
  detailCard: { marginHorizontal: 20, padding: 16, borderWidth: 1, borderColor: colors.goldLine },
  section: { paddingHorizontal: 20, marginTop: 22 },
  serviceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    gap: 12,
  },
  serviceName: { ...fonts.serif, fontSize: 15, color: colors.ink, flex: 1 },
  serviceRate: { ...fonts.heavy, fontSize: 12.5, color: colors.primary },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    gap: 12,
  },
  l: {
    ...fonts.body,
    fontSize: 13,
    color: colors.muted,
  },
  r: {
    ...fonts.bodyBold,
    fontSize: 13,
    color: colors.ink,
    flexShrink: 1,
    textAlign: "right",
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.bg,
    padding: 20,
    paddingBottom: 34,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  reason: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
});
