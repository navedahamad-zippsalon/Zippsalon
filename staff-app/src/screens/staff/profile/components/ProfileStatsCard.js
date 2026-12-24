import { Text, View } from "react-native";
import { ProfileRow, profileStyles as styles } from "./ProfileUi";

export default function ProfileStatsCard({ profile }) {
  return <View style={styles.card}><Text style={styles.heading}>Recorded activity</Text>
    {profile.totalReviews === 0 ? <Text style={styles.muted}>No reviews yet</Text> : <>
      <ProfileRow label="Average rating" value={typeof profile.rating === "number" && profile.totalReviews > 0 ? `${profile.rating.toFixed(1)} / 5` : null} />
      <ProfileRow label="Published reviews" value={profile.totalReviews} />
    </>}
    <ProfileRow label="Posts, including drafts and archived" value={profile.stats?.totalPosts} />
    <ProfileRow label="Recorded post likes" value={profile.stats?.totalLikes} />
  </View>;
}
