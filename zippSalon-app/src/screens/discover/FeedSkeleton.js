import { View, StyleSheet } from "react-native";
import { Card } from "../../components/Card";
import { Skeleton } from "../../components/States";

// Grey placeholder cards shaped like PostCard, shown while the first page loads.
function SkeletonCard() {
  return (
    <Card style={styles.card}>
      <Skeleton borderRadius={0} style={styles.image} />
      <View style={styles.body}>
        <View style={styles.authorRow}>
          <Skeleton width={28} height={28} borderRadius={14} />
          <Skeleton width={160} height={12} />
        </View>
        <Skeleton height={12} style={styles.line} />
        <Skeleton width="60%" height={12} style={styles.line} />
      </View>
    </Card>
  );
}

export function FeedSkeleton({ count = 2 }) {
  return (
    <View>
      {Array.from({ length: count }, (_, index) => (
        <SkeletonCard key={index} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 20,
    marginBottom: 18,
    overflow: "hidden",
  },
  image: {
    width: "100%",
    aspectRatio: 4 / 5,
  },
  body: {
    padding: 14,
  },
  authorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  line: {
    marginTop: 10,
  },
});
