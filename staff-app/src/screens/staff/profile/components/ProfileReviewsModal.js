import { Text, View } from "react-native";
import AppButton from "../../../../components/AppButton";
import { useStaffProfile } from "../context/StaffProfileContext";
import { profileDate } from "../utils/profileHelpers";
import { ProfileModal, ProfileRow, ProfileSectionState, profileStyles as styles } from "./ProfileUi";

export default function ProfileReviewsModal({ onClose }) {
  const state = useStaffProfile();
  const data = state.reviews;
  return <ProfileModal title="My reviews" onClose={onClose}>
    <ProfileSectionState loading={state.loading.reviews || (!data && !state.errors.reviews)} error={state.errors.reviews} onRetry={() => state.load("reviews")}>
      {data && <>
        <View style={styles.card}><Text style={styles.heading}>{data.summary.totalReviews === 0 ? "No reviews yet" : "Published reviews"}</Text>
          <ProfileRow label="Total reviews" value={data.summary.totalReviews} />
          {data.summary.totalReviews > 0 && <ProfileRow label="Average rating" value={data.summary.averageRating} />}
          {[5, 4, 3, 2, 1].map((rating) => <ProfileRow key={rating} label={`${rating} stars`} value={data.summary.ratingDistribution?.[rating]} />)}
        </View>
        <Text style={styles.muted}>Latest published reviews across your staff memberships, up to 100 entries.</Text>
        {data.reviews.map((review) => <View key={review.id} style={styles.card}>
          <ProfileRow label="Customer" value={review.customerName} /><ProfileRow label="Rating" value={review.rating} />
          <ProfileRow label="Service" value={review.service} /><ProfileRow label="Review" value={review.comment} /><ProfileRow label="Date" value={profileDate(review.date)} />
        </View>)}
        <AppButton label="Refresh reviews" secondary onPress={() => state.load("reviews")} />
      </>}
    </ProfileSectionState>
  </ProfileModal>;
}
