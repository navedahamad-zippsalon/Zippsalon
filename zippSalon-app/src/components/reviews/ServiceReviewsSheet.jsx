import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { Icon } from "../Icon";
import { RatingSummary } from "./RatingSummary";
import { ReviewCard } from "./ReviewCard";
import { ratingsFromDistribution, reviewDate } from "./reviewHelpers";
import { reviewsApi } from "../../api/reviews";
import { colors } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

// Bottom sheet with what other customers said about one service.
// Props: visible, onClose, service ({ id, name })
export function ServiceReviewsSheet({ visible, onClose, service }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["serviceReviews", service?.id],
    queryFn: () => reviewsApi.forService(service.id),
    enabled: visible && Boolean(service?.id),
  });

  const reviews = data?.reviews || [];
  const ratings = ratingsFromDistribution(data?.summary?.ratingDistribution);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <Text style={styles.title} numberOfLines={2}>{service?.name}</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Icon name="close" size={24} color={colors.ink} weight="bold" />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          {isLoading ? <ActivityIndicator color={colors.primary} style={styles.center} /> : null}
          {isError ? <Text style={styles.message}>Could not load reviews. Please try again.</Text> : null}
          {!isLoading && !isError && reviews.length === 0 ? (
            <Text style={styles.message}>No reviews for this service yet.</Text>
          ) : null}

          <RatingSummary ratings={ratings} />

          {reviews.map((review) => (
            <ReviewCard
              key={review.id}
              name="Verified customer"
              rating={review.rating}
              text={review.reviewText}
              date={reviewDate(review.createdAt)}
              staff={review.staff?.name}
            />
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  title: { flex: 1, ...fonts.serif, fontSize: 22, color: colors.ink },
  content: { paddingHorizontal: 20, paddingBottom: 40, gap: 12 },
  center: { marginTop: 40 },
  message: { ...fonts.body, color: colors.muted, textAlign: "center", marginTop: 30 },
});
