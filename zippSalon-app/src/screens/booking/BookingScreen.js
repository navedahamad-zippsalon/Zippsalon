import { BillSummary } from "../../components/BillSummary";
import { useRef, useState } from "react";
import { View, Text, ScrollView, Pressable, TextInput, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Platform, Alert } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { TopBar } from "../../components/TopBar";
import { AppText } from "../../components/AppText";
import { Card } from "../../components/Card";
import { Button } from "../../components/Button";
import { useToast } from "../../components/Toast";
import { PaymentMethodPicker } from "../../components/PaymentMethodPicker";
import { bookingsApi } from "../../api/bookings";
import { usePayBooking, invalidateMoney, useWallet as useWalletBalance } from "../../hooks";
import { isCheckoutAvailable } from "../../utils/razorpayCheckout";
import { registerForPush } from "../../utils/push";
import { colors, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";
import { money, minutesToText } from "../../utils/format";

// Salons use India time (the server default is Asia/Kolkata, UTC+05:30, no daylight saving).
// Slot times like "10:00" are in this time zone, so a booking time must carry this offset.
const SALON_UTC_OFFSET = "+05:30";

// Helper: Format Date object to YYYY-MM-DD
function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Helper: Format "09:00" -> "9:00 AM"
function formatClockTime(hhmm) {
  const [h, m] = String(hhmm || "").split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return String(hhmm || "");
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 || 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}

// Helper: Check salon open/closed status and hours for a given Date
function getSalonDayTiming(salon, date) {
  const timings = salon?.timings;
  if (!timings || typeof timings !== "object" || Object.keys(timings).length === 0) {
    return { isOpen: true, openLabel: "9:00 AM – 6:00 PM", closeTime: "18:00" };
  }
  const dayKey = date.toLocaleDateString("en-US", { weekday: "long" }).toLowerCase();
  const dayTiming = timings[dayKey];
  if (!dayTiming || dayTiming.isOpen === false) {
    return { isOpen: false, openLabel: "Closed", closeTime: null };
  }
  const openRaw = dayTiming.open || "09:00";
  const closeRaw = dayTiming.close || "18:00";
  return {
    isOpen: true,
    openLabel: `${formatClockTime(openRaw)} – ${formatClockTime(closeRaw)}`,
    closeTime: closeRaw,
  };
}

// Helper: Check if a "HH:mm" slot on the given date has already passed
function isSlotInPast(date, hhmm) {
  const now = new Date();
  if (toDateKey(date) !== toDateKey(now)) return false;
  const [h, m] = String(hhmm || "").split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return false;
  return h * 60 + m <= now.getHours() * 60 + now.getMinutes();
}

// Helper: Check if a date is open and still has future booking hours left
function hasBookableHours(salon, date) {
  const timing = getSalonDayTiming(salon, date);
  if (!timing.isOpen) return false;
  if (toDateKey(date) !== toDateKey(new Date())) return true;
  if (!timing.closeTime) return true;
  const [h, m] = timing.closeTime.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return true;
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes() + 30 < h * 60 + m;
}

// Generate next 14 days
const DATES = Array.from({ length: 14 }, (_, i) => {
  const d = new Date();
  d.setDate(d.getDate() + i);
  return d;
});

// Fallback slot list when backend availability has not been configured
const DEFAULT_SLOTS = ["10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00", "17:30", "18:00", "18:30"].map((time) => ({
  start: time,
  available: true,
}));

export function BookingScreen() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  const route = useRoute();
  const toast = useToast();
  const queryClient = useQueryClient();

  const { salonId, salon, services: rawServices = [], serviceIds: rawServiceIds = [], staff: routeStaff = [] } = route.params || {};

  // Normalize services so it works whether objects or IDs are passed
  const services = rawServices.length > 0 ? rawServices : rawServiceIds.map((id) => ({ id, name: "Service", price: 0, minutes: 30 }));
  const staffList = Array.isArray(routeStaff) ? routeStaff.filter((s) => s?.id) : [];

  // Form state (auto-select first open day with remaining bookable hours)
  const firstOpenIndex = DATES.findIndex((d) => hasBookableHours(salon, d));
  const [selectedDateIndex, setSelectedDateIndex] = useState(firstOpenIndex >= 0 ? firstOpenIndex : 0);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [selectedStaff, setSelectedStaff] = useState("ANY_AVAILABLE");
  const [couponCode, setCouponCode] = useState("");
  const [appliedDiscount, setAppliedDiscount] = useState(0);
  const [couponMessage, setCouponMessage] = useState("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState(isCheckoutAvailable() ? "ONLINE" : "AT_SALON");
  const [useWallet, setUseWallet] = useState(false);
  const { pay } = usePayBooking();

  // ZippCash balance, so the customer can spend it on this booking
  const { data: wallet } = useWalletBalance();
  const walletBalance = wallet?.balance ?? 0;
  // A ref blocks a quick double tap on the book button. State would still be old on the second tap.
  const submitLock = useRef(false);

  const selectedDate = DATES[selectedDateIndex];
  const selectedDayTiming = getSalonDayTiming(salon, selectedDate);
  const dateKey = toDateKey(selectedDate);
  const serviceIds = services.map((s) => s.id).filter(Boolean);

  // Fetch real availability from backend
  const {
    data: availabilityData,
    isLoading: slotsLoading,
    isError: availabilityError,
    refetch: refetchAvailability,
  } = useQuery({
    queryKey: ["availability", salonId, dateKey, serviceIds],
    queryFn: () =>
      bookingsApi.availability(salonId, {
        date: dateKey,
        serviceIds,
      }),
    enabled: Boolean(salonId) && selectedDayTiming.isOpen,
  });

  const hasLoadedSlots = Array.isArray(availabilityData?.slots);
  const slots = !selectedDayTiming.isOpen ? [] : hasLoadedSlots ? availabilityData.slots : [];
  const hasFutureSlots = slots.some((s) => {
    const timeString = typeof s === "string" ? s : s.start;
    const backendAvailable = typeof s === "string" ? true : s.available !== false;
    return backendAvailable && !isSlotInPast(selectedDate, timeString);
  });

  // Bill calculations
  const subtotal = services.reduce((sum, s) => sum + (Number(s.price) || 0), 0);
  const totalDuration = services.reduce((sum, s) => sum + (Number(s.minutes) || 30), 0);
  const finalAmount = Math.max(0, subtotal - appliedDiscount);

  // Apply Coupon
  const applyCoupon = async () => {
    const code = couponCode.trim();
    if (!code) return;
    try {
      const res = await bookingsApi.validateCoupon({
        code,
        salonId,
        amount: subtotal,
        serviceIds,
      });
      const discount = Number(
        res?.discountAmount ?? res?.discount ?? res?.data?.discountAmount ?? res?.data?.discount ?? 0
      );
      if (discount <= 0) {
        setAppliedDiscount(0);
        setCouponMessage("This coupon does not apply to your selected services.");
        return;
      }
      setAppliedDiscount(discount);
      setCouponMessage(`Discount of ${money(discount)} applied!`);
      toast("Coupon applied successfully!");
    } catch (err) {
      setAppliedDiscount(0);
      setCouponMessage(err?.response?.data?.message || "Invalid or expired coupon code");
    }
  };

  const removeCoupon = () => {
    setCouponCode("");
    setAppliedDiscount(0);
    setCouponMessage("");
  };

  // Confirm Booking
  const handleConfirm = async () => {
    if (submitLock.current) return;
    if (!selectedSlot) {
      toast("Please pick a time slot");
      return;
    }

    // Check this first so we never create a booking we cannot pay for
    if (paymentMethod === "ONLINE" && finalAmount > 0 && !isCheckoutAvailable()) {
      toast("Online payment is not available in this build. Choose Pay at salon.");
      return;
    }

    submitLock.current = true;
    setIsSubmitting(true);
    try {
      // Slot times are salon wall-clock times, so send them with the salon's offset
      const bookingDateIso = `${dateKey}T${selectedSlot}:00${SALON_UTC_OFFSET}`;

      const payload = {
        salonId,
        items: services.map((s) => (s.isPackage ? { comboId: s.id } : { serviceId: s.id })),
        bookingDate: bookingDateIso,
        staffId: selectedStaff === "ANY_AVAILABLE" ? undefined : selectedStaff,
        couponCode: appliedDiscount > 0 ? couponCode.trim() : undefined,
        notes: notes.trim() || undefined,
      };

      const result = await bookingsApi.create(payload);

      // Online payment happens right after the booking is created.
      // If it fails, the booking still exists and can be paid later from its detail screen.
      let paymentStatus = null;
      if (paymentMethod === "ONLINE" && finalAmount > 0 && result?.id) {
        const payment = await pay({ bookingId: result.id, salonName: salon?.name, useWallet });
        paymentStatus = payment.status;
        if (payment.walletMessage) toast(payment.walletMessage);
        if (payment.status === "CANCELLED") toast("Payment cancelled. You can pay from your booking.");
        if (payment.status === "FAILED") toast(payment.message || "Payment failed. You can try again from your booking.");
        if (payment.status === "PENDING") toast("Payment received. We are confirming it.");
      }

      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      // A referral reward can be paid when the first booking is made.
      invalidateMoney(queryClient);

      // Request push permission after the first successful booking
      registerForPush().catch(() => {});

      // Navigate to confirmation screen
      nav.replace("BookingDetail", {
        bookingId: result?.id,
        booking: {
          ...result,
          salon: salon || { name: "Zipp Salon" },
          services,
          total: finalAmount,
          bookingDate: bookingDateIso,
          bookingStatus: "CONFIRMED",
          paid: paymentStatus === "PAID",
        },
        isNew: true,
      });
    } catch (err) {
      if (err?.response?.status === 409) {
        setSelectedSlot(null);
        refetchAvailability();
      }
      if (err?.response?.data?.code === "PROFILE_INCOMPLETE") {
        Alert.alert("Complete Your Profile", "Please complete your profile (name, date of birth, gender, and address) before booking an appointment.", [
          { text: "Later", style: "cancel" },
          {
            text: "Edit Profile",
            onPress: () => nav.navigate("Tabs", { screen: "Profile" }),
          },
        ]);
        return;
      }
      const msg = err?.response?.data?.message || "Could not place booking. Please check connection and try again.";
      toast(msg);
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  };

  const buttonTitle = paymentMethod === "ONLINE" && finalAmount > 0 ? "Pay & Book" : "Confirm & Book";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <TopBar title="Book Appointment" />

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 110 + insets.bottom, paddingHorizontal: 20 }}>
          {/* Salon Summary Card */}
          <Card style={styles.sectionCard}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={styles.iconCircle}>
                <Ionicons name="storefront-outline" size={22} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.salonName}>{salon?.name || "Salon"}</Text>
                <Text style={styles.salonAddress} numberOfLines={1}>
                  {salon?.address?.line1 || salon?.city || "Selected branch"}
                </Text>
                <View style={styles.hoursRow}>
                  <Ionicons
                    name="time-outline"
                    size={14}
                    color={selectedDayTiming.isOpen ? colors.success : colors.rose}
                  />
                  <Text
                    style={[
                      styles.hoursText,
                      { color: selectedDayTiming.isOpen ? colors.success : colors.rose },
                    ]}
                  >
                    {selectedDayTiming.isOpen
                      ? `Open ${selectedDayTiming.openLabel}`
                      : "Closed on this day"}
                  </Text>
                </View>
              </View>
            </View>
          </Card>

          {/* Selected Services Summary */}
          <View style={styles.section}>
            <AppText variant="eyebrow" style={styles.sectionHeader}>
              Selected Services ({services.length})
            </AppText>
            <Card style={styles.sectionCard}>
              {services.map((item, idx) => (
                <View key={item.id || idx} style={[styles.serviceRow, idx === services.length - 1 && { borderBottomWidth: 0 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.serviceName}>{item.name}</Text>
                    <Text style={styles.serviceMeta}>{minutesToText(item.minutes || 30)}</Text>
                  </View>
                  <Text style={styles.servicePrice}>{money(item.price)}</Text>
                </View>
              ))}
              <View style={styles.durationBanner}>
                <Ionicons name="time-outline" size={16} color={colors.muted} />
                <Text style={styles.durationBannerText}>Total estimated time: {minutesToText(totalDuration)}</Text>
              </View>
            </Card>
          </View>

          {/* Date Picker Strip */}
          <View style={styles.section}>
            <AppText variant="eyebrow" style={styles.sectionHeader}>
              Select Date
            </AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
              {DATES.map((date, idx) => {
                const isSelected = selectedDateIndex === idx;
                const dayName = date.toLocaleDateString("en-IN", { weekday: "short" });
                const dayNum = date.getDate();
                const isToday = idx === 0;
                const { isOpen } = getSalonDayTiming(salon, date);

                return (
                  <Pressable
                    key={idx}
                    disabled={!isOpen}
                    onPress={() => {
                      setSelectedDateIndex(idx);
                      setSelectedSlot(null); // Reset slot on date change
                    }}
                    style={[
                      styles.dateCard,
                      isSelected && styles.dateCardSelected,
                      !isOpen && styles.dateCardClosed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        isSelected && styles.dayTextSelected,
                        !isOpen && styles.dayTextClosed,
                      ]}
                    >
                      {isToday ? "Today" : dayName}
                    </Text>
                    <Text
                      style={[
                        styles.dateNum,
                        isSelected && styles.dateNumSelected,
                        !isOpen && styles.dayTextClosed,
                      ]}
                    >
                      {dayNum}
                    </Text>
                    {!isOpen && <Text style={styles.closedTag}>Closed</Text>}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Time Slots Picker */}
          <View style={styles.section}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <AppText variant="eyebrow" style={[styles.sectionHeader, { marginBottom: 0 }]}>
                Select Time Slot
              </AppText>
              {slotsLoading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : selectedDayTiming.isOpen ? (
                <Text style={styles.hoursCaption}>{selectedDayTiming.openLabel}</Text>
              ) : null}
            </View>

            {!slotsLoading && availabilityError ? (
              <Card style={styles.closedNoticeCard}>
                <Ionicons name="alert-circle-outline" size={22} color={colors.rose} />
                <Text style={styles.closedNoticeText}>
                  Couldn't load live slots. Check your connection and try again.
                </Text>
                <Button title="Retry" size="sm" variant="outline" onPress={refetchAvailability} />
              </Card>
            ) : !slotsLoading && (!selectedDayTiming.isOpen || slots.length === 0 || !hasFutureSlots) ? (
              <Card style={styles.closedNoticeCard}>
                <Ionicons name="calendar-outline" size={22} color={colors.rose} />
                <Text style={styles.closedNoticeText}>
                  {!selectedDayTiming.isOpen
                    ? "Salon is closed on this day. Please pick another date."
                    : "No remaining slots available for this day. Please pick another date."}
                </Text>
              </Card>
            ) : (
              <View style={styles.slotGrid}>
                {slots.map((s, idx) => {
                  const timeString = typeof s === "string" ? s : s.start;
                  const backendAvailable = typeof s === "string" ? true : s.available !== false;
                  const isAvailable = backendAvailable && !isSlotInPast(selectedDate, timeString);
                  const isSelected = selectedSlot === timeString;

                  return (
                    <Pressable
                      key={idx}
                      disabled={!isAvailable}
                      onPress={() => setSelectedSlot(timeString)}
                      style={[styles.slotPill, isSelected && styles.slotPillSelected, !isAvailable && styles.slotPillDisabled]}
                    >
                      <Text style={[styles.slotText, isSelected && styles.slotTextSelected, !isAvailable && styles.slotTextDisabled]}>{timeString}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {/* Stylist Selection */}
          <View style={styles.section}>
            <AppText variant="eyebrow" style={styles.sectionHeader}>
              Stylist / Professional
            </AppText>
            <Card style={styles.sectionCard}>
              <Pressable onPress={() => setSelectedStaff("ANY_AVAILABLE")} style={[styles.staffRow, selectedStaff === "ANY_AVAILABLE" && styles.staffRowSelected]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.staffTitle}>Any Available Professional</Text>
                  <Text style={styles.staffSub}>Fastest service allocation</Text>
                </View>
                <Ionicons name={selectedStaff === "ANY_AVAILABLE" ? "checkmark-circle" : "ellipse-outline"} size={20} color={selectedStaff === "ANY_AVAILABLE" ? colors.primary : colors.muted} />
              </Pressable>
              {staffList.map((member) => {
                const isSelected = selectedStaff === member.id;
                return (
                  <Pressable
                    key={member.id}
                    onPress={() => setSelectedStaff(member.id)}
                    style={[styles.staffRow, { borderTopWidth: 1, borderTopColor: colors.line, marginTop: 10, paddingTop: 12 }, isSelected && styles.staffRowSelected]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.staffTitle}>{member.name || "Stylist"}</Text>
                      <Text style={styles.staffSub}>{member.designation || member.role || "Salon Professional"}</Text>
                    </View>
                    <Ionicons name={isSelected ? "checkmark-circle" : "ellipse-outline"} size={20} color={isSelected ? colors.primary : colors.muted} />
                  </Pressable>
                );
              })}
            </Card>
          </View>

          {/* Coupon Code Input */}
          <View style={styles.section}>
            <AppText variant="eyebrow" style={styles.sectionHeader}>
              Coupon & Offers
            </AppText>
            <Card style={styles.sectionCard}>
              <View style={styles.couponRow}>
                <TextInput
                  style={styles.couponInput}
                  placeholder="Enter promo code"
                  placeholderTextColor={colors.muted}
                  value={couponCode}
                  onChangeText={(text) => {
                    setCouponCode(text);
                    if (appliedDiscount > 0) setAppliedDiscount(0);
                    setCouponMessage("");
                  }}
                  autoCapitalize="characters"
                />
                {appliedDiscount > 0 ? (
                  <Button title="Remove" size="sm" variant="outline" onPress={removeCoupon} />
                ) : (
                  <Button title="Apply" size="sm" variant="outline" onPress={applyCoupon} disabled={!couponCode.trim()} />
                )}
              </View>
              {couponMessage ? <Text style={[styles.couponMsg, appliedDiscount > 0 ? { color: colors.success } : { color: colors.rose }]}>{couponMessage}</Text> : null}
            </Card>
          </View>

          {/* Special Requests / Notes */}
          <View style={styles.section}>
            <AppText variant="eyebrow" style={styles.sectionHeader}>
              Special Instructions (Optional)
            </AppText>
            <Card style={styles.sectionCard}>
              <TextInput
                style={styles.notesInput}
                placeholder="e.g. skin sensitivity, specific haircut style..."
                placeholderTextColor={colors.muted}
                value={notes}
                onChangeText={setNotes}
                multiline
                numberOfLines={3}
              />
            </Card>
          </View>

          {/* Payment Method */}
          <View style={styles.section}>
            <AppText variant="eyebrow" style={styles.sectionHeader}>
              Payment Method
            </AppText>
            <PaymentMethodPicker
              method={paymentMethod}
              onChangeMethod={setPaymentMethod}
              walletBalance={walletBalance}
              useWallet={useWallet}
              onToggleWallet={setUseWallet}
            />
          </View>

          {/* Bill Breakdown */}
          <View style={styles.section}>
            <AppText variant="eyebrow" style={styles.sectionHeader}>
              Payment Summary
            </AppText>
            <BillSummary
              subtotal={subtotal}
              discount={appliedDiscount}
              total={finalAmount}
              taxNote="GST, if applicable, is added on your final invoice"
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Sticky Bottom Action Tray */}
      <View style={[styles.bottomTray, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <View>
          <Text style={styles.bottomTraySub}>
            {selectedSlot ? `Total · ${formatClockTime(selectedSlot)}` : "Pick a time slot"}
          </Text>
          <Text style={styles.bottomTrayTotal}>{money(finalAmount)}</Text>
        </View>
        <Button
          title={isSubmitting ? "Please wait..." : buttonTitle}
          size="md"
          loading={isSubmitting}
          disabled={isSubmitting || availabilityError || !selectedDayTiming.isOpen || !hasFutureSlots}
          onPress={handleConfirm}
          style={{ minWidth: 160 }}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 18,
  },
  sectionHeader: {
    marginBottom: 8,
    ...fonts.bodyBold,
  },
  sectionCard: {
    padding: 16,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryTint,
    alignItems: "center",
    justifyContent: "center",
  },
  salonName: {
    ...fonts.heavy,
    fontSize: 16,
    color: colors.ink,
  },
  salonAddress: {
    ...fonts.body,
    fontSize: 12.5,
    color: colors.muted,
    marginTop: 2,
  },
  serviceRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  serviceName: {
    ...fonts.bodyBold,
    fontSize: 14,
    color: colors.ink,
  },
  serviceMeta: {
    ...fonts.body,
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  servicePrice: {
    ...fonts.monoBold,
    fontSize: 14,
    color: colors.ink,
  },
  durationBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    paddingTop: 8,
  },
  durationBannerText: {
    ...fonts.body,
    fontSize: 12,
    color: colors.muted,
  },
  dateCard: {
    width: 66,
    height: 74,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  dateCardSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dayText: {
    ...fonts.body,
    fontSize: 11,
    color: colors.muted,
  },
  dayTextSelected: {
    color: colors.white,
    ...fonts.bodyBold,
  },
  dateNum: {
    ...fonts.heavy,
    fontSize: 18,
    color: colors.ink,
  },
  dateNumSelected: {
    color: colors.white,
  },
  dateCardClosed: {
    backgroundColor: colors.surface2,
    borderColor: colors.line,
    opacity: 0.65,
  },
  dayTextClosed: {
    color: colors.muted,
  },
  closedTag: {
    ...fonts.bodyBold,
    fontSize: 9.5,
    color: colors.rose,
    marginTop: 1,
  },
  hoursRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
  },
  hoursText: {
    ...fonts.bodyBold,
    fontSize: 12,
  },
  hoursCaption: {
    ...fonts.mono,
    fontSize: 11.5,
    color: colors.muted,
  },
  closedNoticeCard: {
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.roseTint,
    borderColor: colors.rose,
  },
  closedNoticeText: {
    flex: 1,
    ...fonts.body,
    fontSize: 13,
    color: colors.ink,
  },
  slotGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 4,
  },
  slotPill: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  slotPillSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  slotPillDisabled: {
    backgroundColor: colors.surface2,
    borderColor: colors.line,
    opacity: 0.5,
  },
  slotText: {
    ...fonts.monoBold,
    fontSize: 13,
    color: colors.ink,
  },
  slotTextSelected: {
    color: colors.white,
  },
  slotTextDisabled: {
    color: colors.muted,
  },
  staffRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
  },
  staffRowSelected: {
    opacity: 1,
  },
  staffTitle: {
    ...fonts.bodyBold,
    fontSize: 14,
    color: colors.ink,
  },
  staffSub: {
    ...fonts.body,
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  couponRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  couponInput: {
    flex: 1,
    height: 42,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    ...fonts.monoBold,
    fontSize: 13,
    color: colors.ink,
  },
  couponMsg: {
    ...fonts.body,
    fontSize: 12,
    marginTop: 8,
  },
  notesInput: {
    ...fonts.body,
    fontSize: 13,
    color: colors.ink,
    minHeight: 60,
    textAlignVertical: "top",
  },
  billRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
  },
  billLabel: {
    ...fonts.body,
    fontSize: 13.5,
    color: colors.inkSoft,
  },
  billVal: {
    ...fonts.monoBold,
    fontSize: 13.5,
    color: colors.ink,
  },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    marginTop: 6,
    paddingTop: 10,
  },
  totalLabel: {
    ...fonts.heavy,
    fontSize: 15,
    color: colors.ink,
  },
  totalVal: {
    ...fonts.monoBold,
    fontSize: 17,
    color: colors.primary,
  },
  bottomTray: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: 20,
    paddingTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    ...shadow.card,
  },
  bottomTraySub: {
    ...fonts.body,
    fontSize: 11,
    color: colors.muted,
  },
  bottomTrayTotal: {
    ...fonts.monoBold,
    fontSize: 18,
    color: colors.ink,
    marginTop: 2,
  },
});
