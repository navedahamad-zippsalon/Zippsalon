import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Screen } from "../../components/Screen";
import { TopBar } from "../../components/TopBar";
import { AppText } from "../../components/AppText";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import { useToast } from "../../components/Toast";
import { ReviewCard } from "../../components/reviews/ReviewCard";
import { WriteReviewSheet } from "../../components/reviews/WriteReviewSheet";
import { reviewDate, reviewStatusBadge } from "../../components/reviews/reviewHelpers";
import { reviewsApi } from "../../api/reviews";
import { bookingsApi } from "../../api/bookings";
import { reviewErrorMessage } from "../../api/errors";
import { queryKeys } from "../../api/queryKeys";
import { normalizeBooking } from "../../utils/bookingNormalizer";
import { colors, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

export function MyReviewsScreen() {
  const toast = useToast();
  const qc = useQueryClient();

  const [editing, setEditing] = useState(null); // review being edited
  const [writing, setWriting] = useState(null); // booking being reviewed

  const reviews = useQuery({ queryKey: queryKeys.myReviews, queryFn: () => reviewsApi.mine() });
  const bookings = useQuery({ queryKey: ["bookings"], queryFn: () => bookingsApi.myBookings() });

  // Completed visits that have no review yet
  const waiting = (bookings.data || [])
    .map(normalizeBooking)
    .filter((b) => b && b.status === "completed" && !b.rating);

  // Keep each visit's reviews together: the salon review first, then its service reviews
  const visits = {};
  (reviews.data || []).forEach((review) => {
    const visitId = review.booking?.id || review.id;
    visits[visitId] = [...(visits[visitId] || []), review];
  });
  const orderedReviews = Object.values(visits).flatMap((group) => [
    ...group.filter((r) => r.reviewType !== "SERVICE"),
    ...group.filter((r) => r.reviewType === "SERVICE"),
  ]);

  const refresh = () => {
    reviews.refetch();
    bookings.refetch();
  };

  const confirmDelete = (review) => {
    Alert.alert("Delete this review?", "This can't be undone.", [
      { text: "Keep it", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => remove(review) },
    ]);
  };

  const remove = async (review) => {
    try {
      await reviewsApi.remove(review.id);
      qc.invalidateQueries({ queryKey: queryKeys.myReviews });
      qc.invalidateQueries({ queryKey: ["bookings"] });
      toast("Review deleted");
    } catch (e) {
      toast(reviewErrorMessage(e));
    }
  };

  const actions = (review) => (
    <View style={styles.actions}>
      <Pressable onPress={() => setEditing(review)} hitSlop={8}>
        <Text style={styles.action}>Edit</Text>
      </Pressable>
      <Pressable onPress={() => confirmDelete(review)} hitSlop={8}>
        <Text style={[styles.action, { color: colors.rose }]}>Delete</Text>
      </Pressable>
    </View>
  );

  let body;
  if (reviews.isLoading) {
    body = (
      <View style={{ gap: 14, marginTop: 14 }}>
        <Skeleton style={{ height: 140, borderRadius: radius.lg }} />
        <Skeleton style={{ height: 140, borderRadius: radius.lg }} />
      </View>
    );
  } else if (reviews.isError) {
    body = <ErrorState title="Couldn't load reviews" onRetry={reviews.refetch} />;
  } else if (!reviews.data.length && !waiting.length) {
    body = (
      <EmptyState
        icon="favorite"
        title="No reviews yet"
        message="After a visit, share how it went. Your words help others choose."
      />
    );
  } else {
    body = orderedReviews.map((review) => (
      <ReviewCard
        key={review.id}
        name={review.salon?.name || "Salon"}
        serviceName={review.reviewType === "SERVICE" ? review.service?.name || review.bookingService?.name : null}
        title={review.booking?.bookingNumber ? `Booking #${review.booking.bookingNumber}` : null}
        rating={review.rating}
        text={review.comment}
        date={reviewDate(review.createdAt)}
        badge={reviewStatusBadge(review)}
        right={actions(review)}
      />
    ));
  }

  return (
    <Screen refreshing={reviews.isRefetching} onRefresh={refresh}>
      <TopBar title="My Reviews" />
      <View style={styles.body}>
        {waiting.length > 0 ? (
          <View>
            <AppText variant="eyebrow">Waiting for your review</AppText>
            {waiting.map((b) => (
              <Pressable key={b.id} onPress={() => setWriting(b)} style={styles.waiting}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.waitingSalon}>{b.salon}</Text>
                  <Text style={styles.waitingMeta} numberOfLines={1}>
                    {b.services} · {b.dateLabel}
                  </Text>
                </View>
                <Text style={styles.waitingCta}>Write review</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {reviews.data?.length ? (
          <AppText variant="eyebrow" style={{ marginTop: 28 }}>Your reviews</AppText>
        ) : null}
        {body}
      </View>

      {writing ? (
        <WriteReviewSheet visible booking={writing} onClose={() => setWriting(null)} />
      ) : null}
      {editing ? (
        <WriteReviewSheet visible review={editing} onClose={() => setEditing(null)} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 8 },
  actions: { flexDirection: "row", gap: 16 },
  action: { ...fonts.bodyBold, fontSize: 12.5, color: colors.primary },
  waiting: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 12,
    padding: 16,
    borderRadius: radius.lg,
    backgroundColor: colors.goldTint,
    borderWidth: 1,
    borderColor: colors.gold,
    ...shadow.glow,
  },
  waitingSalon: { ...fonts.serif, fontSize: 16, color: colors.ink },
  waitingMeta: { ...fonts.body, fontSize: 12, color: colors.inkSoft, marginTop: 2 },
  waitingCta: { ...fonts.heavy, fontSize: 12.5, color: colors.primary },
});
