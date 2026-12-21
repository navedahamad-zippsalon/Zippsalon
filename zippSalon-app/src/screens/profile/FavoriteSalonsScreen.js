import { Pressable, StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { followApi } from "../../api/feed";
import { errorMessage } from "../../api/client";
import { Screen } from "../../components/Screen";
import { TopBar } from "../../components/TopBar";
import { SalonCard } from "../../components/SalonCard";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import { useToast } from "../../components/Toast";
import { colors, radius, spacing } from "../../theme/colors";

export function FavoriteSalonsScreen() {
  const nav = useNavigation();
  const toast = useToast();
  const queryClient = useQueryClient();

  const {
    data: salons = [],
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["customer", "favorites"],
    queryFn: followApi.list,
  });

  const unfollowMutation = useMutation({
    mutationFn: (salonId) => followApi.unfollow(salonId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer", "favorites"] });
      queryClient.invalidateQueries({ queryKey: ["customer", "profile", "dashboard"] });
      toast("Removed from favorites.");
    },
    onError: (err) => toast(errorMessage(err)),
  });

  return (
    <Screen refreshing={isRefetching} onRefresh={refetch} bottomPad={40}>
      <TopBar title="Favorite Salons" />

      {isLoading ? (
        <View style={styles.skeletonList}>
          <Skeleton height={110} borderRadius={radius.md} />
          <Skeleton height={110} borderRadius={radius.md} />
          <Skeleton height={110} borderRadius={radius.md} />
        </View>
      ) : isError ? (
        <ErrorState onRetry={refetch} />
      ) : salons.length === 0 ? (
        <EmptyState
          icon="favorite"
          title="No favorite salons yet"
          message="Tap the heart on any salon to save it here for quick booking."
          actionLabel="Explore Salons"
          onAction={() => nav.navigate("Search")}
        />
      ) : (
        <View style={styles.list}>
          {salons.map((salon) => {
            const removing =
              unfollowMutation.isPending && unfollowMutation.variables === salon.id;

            return (
              <View key={salon.id} style={styles.cardWrap}>
                <SalonCard
                  salon={salon}
                  onPress={() => nav.navigate("Salon", { salonId: salon.id, salon })}
                />
                <Pressable
                  onPress={() => unfollowMutation.mutate(salon.id)}
                  disabled={removing}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.heartBtn,
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Ionicons
                    name="heart"
                    size={18}
                    color={colors.rose}
                  />
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  skeletonList: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  list: {
    paddingTop: spacing.sm,
  },
  cardWrap: {
    position: "relative",
  },
  heartBtn: {
    position: "absolute",
    top: 10,
    right: 30,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.roseTint,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.line,
  },
});
