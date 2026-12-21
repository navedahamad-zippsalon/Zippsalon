import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RatingInput } from "./RatingInput";
import { ServiceRatingCard } from "./ServiceRatingCard";
import { MOODS, PROMPTS } from "./reviewHelpers";
import { useToast } from "../Toast";
import { Icon } from "../Icon";
import { reviewsApi } from "../../api/reviews";
import { reviewErrorMessage } from "../../api/errors";
import { queryKeys } from "../../api/queryKeys";
import { colors, gradients, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

const MAX_LENGTH = 5000;

// Each service is stored in `serviceRatings` under this key.
const serviceKey = (s) => `${s.bookingServiceId}:${s.serviceId}`;

// Full-height sheet for reviewing a visit. Three steps:
//   "salon"    - rate the salon
//   "services" - rate each service from the visit (optional)
//   "thanks"   - confirmation
//
// Write: pass `booking` ({ id, salon, services, dateLabel }).
// Edit:  pass `review` (a review from the server). Edit is a single step.
// `onDone(rating)` is called after the salon review is saved.
export function WriteReviewSheet({ visible, onClose, booking, review, onDone }) {
  const toast = useToast();
  const qc = useQueryClient();
  const isEdit = Boolean(review);
  const isServiceReview = review?.reviewType === "SERVICE";

  const [stars, setStars] = useState(review?.rating || 0);
  const [text, setText] = useState(review?.comment || "");
  const [serviceRatings, setServiceRatings] = useState({});
  const [step, setStep] = useState(null);
  const [busy, setBusy] = useState(false);

  // Which services of this visit can still be reviewed
  const eligibility = useQuery({
    queryKey: ["reviewEligibility", booking?.id],
    queryFn: () => reviewsApi.eligibility(booking.id),
    enabled: Boolean(booking?.id) && !isEdit,
  });
  const servicesToRate = (eligibility.data?.serviceReviews || []).filter(
    (s) => s.eligible && !s.submitted
  );
  const salonAlreadyReviewed = Boolean(eligibility.data?.salonReview?.submitted);

  // Start on the services step when the salon was already reviewed earlier
  const currentStep = step || (salonAlreadyReviewed ? "services" : "salon");

  const salonName = booking?.salon || review?.salon?.name || "your salon";
  const reviewedService = review?.service?.name || review?.bookingService?.name;
  const subtitle = isServiceReview
    ? reviewedService
    : booking?.services || review?.booking?.bookingNumber || "";
  // Editing a live review sends it back for approval, so we warn first.
  const willBeReviewed = isEdit && review.status === "APPROVED";

  const addPrompt = (word) => setText((old) => (old ? `${old} ${word}: ` : `${word}: `));

  const refreshLists = () => {
    qc.invalidateQueries({ queryKey: queryKeys.myReviews });
    qc.invalidateQueries({ queryKey: ["bookings"] });
    if (booking?.id) {
      qc.invalidateQueries({ queryKey: ["booking", booking.id] });
      qc.invalidateQueries({ queryKey: ["reviewEligibility", booking.id] });
    }
  };

  const saved = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

  // Edit mode: save the changed rating or text
  const saveEdit = async () => {
    if (!stars) return toast("Please choose a star rating");
    setBusy(true);
    try {
      await reviewsApi.update(review.id, { rating: stars, text });
      saved();
      refreshLists();
      setStep("thanks");
    } catch (e) {
      toast(reviewErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // Step 1: save the salon review, then move on to the services (if there are any)
  const saveSalon = async () => {
    if (!stars) return toast("Please choose a star rating");
    setBusy(true);
    try {
      await reviewsApi.create({ bookingId: booking.id, rating: stars, text });
      saved();
      refreshLists();
      onDone?.(stars);
      setStep(servicesToRate.length ? "services" : "thanks");
    } catch (e) {
      toast(reviewErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // Step 2: save every service that got a star rating
  const saveServices = async () => {
    const rated = servicesToRate.filter((s) => serviceRatings[serviceKey(s)]?.stars);
    if (!rated.length) return toast("Rate at least one service, or skip");
    setBusy(true);
    try {
      for (const service of rated) {
        const { stars: serviceStars, text: serviceText } = serviceRatings[serviceKey(service)];
        await reviewsApi.create({
          bookingId: booking.id,
          rating: serviceStars,
          text: serviceText,
          service,
        });
      }
      saved();
      refreshLists();
      setStep("thanks");
    } catch (e) {
      refreshLists();
      toast(reviewErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setStep(null);
    onClose();
  };

  const changeService = (service, value) =>
    setServiceRatings((old) => ({ ...old, [serviceKey(service)]: value }));

  // Gold bars at the top: where you are in the flow
  const showProgress = !isEdit && currentStep !== "thanks" && (servicesToRate.length > 0 || salonAlreadyReviewed);

  const submitLabel = () => {
    if (busy) return "Saving…";
    if (isEdit) return "Save changes";
    return servicesToRate.length ? "Continue" : "Share review";
  };

  const renderSalonStep = () => (
    <>
      <Text style={styles.eyebrow}>{isEdit ? "EDIT YOUR REVIEW" : "YOUR EXPERIENCE"}</Text>
      <Text style={styles.heading}>
        {isServiceReview ? `How was\n${reviewedService}?` : `How was your visit\nto ${salonName}?`}
      </Text>
      {subtitle && !isServiceReview ? <Text style={styles.sub}>{subtitle}</Text> : null}

      <View style={styles.stars}>
        <RatingInput value={stars} onChange={setStars} />
        <Text style={styles.mood}>{stars ? MOODS[stars] : "Tap a star to rate"}</Text>
      </View>

      {!isServiceReview ? (
        <View style={styles.chips}>
          {PROMPTS.map((word) => (
            <Pressable key={word} onPress={() => addPrompt(word)} style={styles.chip}>
              <Text style={styles.chipText}>+ {word}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <TextInput
        value={text}
        onChangeText={setText}
        multiline
        maxLength={MAX_LENGTH}
        placeholder="Tell others about your experience (optional)"
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
      <Text style={styles.counter}>{text.length} / {MAX_LENGTH}</Text>

      {willBeReviewed ? (
        <Text style={styles.notice}>
          Saving changes sends your review back for approval. It will be hidden until then.
        </Text>
      ) : null}

      <GoldButton label={submitLabel()} busy={busy} onPress={isEdit ? saveEdit : saveSalon} />
    </>
  );

  const renderServicesStep = () => (
    <>
      <Text style={styles.eyebrow}>EVERY DETAIL COUNTS</Text>
      <Text style={styles.heading}>Rate your{"\n"}services</Text>
      <Text style={styles.sub}>Tell us how each treatment felt. You can skip any you like.</Text>

      {servicesToRate.map((service) => (
        <ServiceRatingCard
          key={serviceKey(service)}
          name={service.serviceName}
          value={serviceRatings[serviceKey(service)] || { stars: 0, text: "" }}
          onChange={(value) => changeService(service, value)}
        />
      ))}

      <GoldButton label={busy ? "Saving…" : "Share ratings"} busy={busy} onPress={saveServices} />
      <Pressable onPress={() => setStep("thanks")} style={styles.skip} hitSlop={10}>
        <Text style={styles.skipText}>Skip for now</Text>
      </Pressable>
    </>
  );

  const renderThanks = () => (
    <View style={styles.thanks}>
      <View style={styles.thanksStar}>
        <Icon name="favorite" size={56} color={colors.gold} weight="fill" />
      </View>
      <Text style={styles.heading}>Thank you</Text>
      <Text style={styles.sub}>
        {isEdit
          ? "Your changes were saved."
          : `Your review will appear on ${salonName} once it has been approved.`}
      </Text>
      <View style={{ marginTop: 30 }}>
        <GoldButton label="Done" onPress={close} />
      </View>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <LinearGradient colors={gradients.luxe} style={styles.fill}>
        <KeyboardAvoidingView
          style={styles.fill}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.topRow}>
            {showProgress ? (
              <View style={styles.progress}>
                <View style={[styles.bar, styles.barOn]} />
                <View style={[styles.bar, currentStep === "services" && styles.barOn]} />
              </View>
            ) : (
              <View />
            )}
            <Pressable onPress={close} hitSlop={12}>
              <Icon name="close" size={24} color={colors.onDark} weight="bold" />
            </Pressable>
          </View>

          {currentStep === "thanks" ? (
            renderThanks()
          ) : (
            <ScrollView
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {currentStep === "services" ? renderServicesStep() : renderSalonStep()}
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </LinearGradient>
    </Modal>
  );
}

// The gold pill button used on every step
function GoldButton({ label, onPress, busy }) {
  return (
    <Pressable onPress={onPress} disabled={busy} style={styles.submitWrap}>
      <LinearGradient colors={gradients.gold} style={[styles.button, busy && { opacity: 0.6 }]}>
        <Text style={styles.buttonText}>{label}</Text>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 26,
    paddingTop: 58,
    paddingBottom: 10,
  },
  progress: { flexDirection: "row", gap: 6 },
  bar: { width: 34, height: 3, borderRadius: 2, backgroundColor: colors.whiteSoft },
  barOn: { backgroundColor: colors.gold },
  content: { paddingHorizontal: 26, paddingBottom: 40 },
  eyebrow: { ...fonts.bodyBold, fontSize: 11, letterSpacing: 2.6, color: colors.gold },
  heading: { ...fonts.serif, fontSize: 32, lineHeight: 40, color: colors.white, marginTop: 10 },
  sub: { ...fonts.body, fontSize: 14, lineHeight: 21, color: colors.onDark, marginTop: 10 },
  stars: { marginTop: 34, gap: 14 },
  mood: { ...fonts.serif, fontSize: 18, color: colors.gold, textAlign: "center", marginTop: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 30 },
  chip: {
    borderWidth: 1,
    borderColor: colors.goldLine,
    backgroundColor: colors.glass,
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 13,
  },
  chipText: { ...fonts.bodyBold, fontSize: 12, color: colors.onDark },
  input: {
    minHeight: 130,
    marginTop: 16,
    padding: 16,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.goldLine,
    ...fonts.body,
    fontSize: 14,
    lineHeight: 21,
    color: colors.ink,
    textAlignVertical: "top",
  },
  counter: { ...fonts.body, fontSize: 11, color: colors.onDark, textAlign: "right", marginTop: 6 },
  notice: { ...fonts.body, fontSize: 12.5, lineHeight: 18, color: colors.gold, marginTop: 14 },
  submitWrap: { marginTop: 26, ...shadow.glow },
  button: { borderRadius: radius.pill, paddingVertical: 16, alignItems: "center" },
  buttonText: { ...fonts.heavy, fontSize: 15, letterSpacing: 0.6, color: "#3A2205" },
  skip: { alignSelf: "center", marginTop: 18 },
  skipText: { ...fonts.bodyBold, fontSize: 13, letterSpacing: 0.6, color: colors.onDark },
  thanks: { flex: 1, justifyContent: "center", paddingHorizontal: 30, marginTop: -60 },
  thanksStar: { marginBottom: 6 },
});
