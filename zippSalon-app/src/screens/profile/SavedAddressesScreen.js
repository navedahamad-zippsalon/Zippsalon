import { Alert, Pressable, StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { addressApi } from "../../api/addresses";
import { errorMessage } from "../../api/client";
import { Screen } from "../../components/Screen";
import { TopBar } from "../../components/TopBar";
import { Card } from "../../components/Card";
import { Badge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { AppText } from "../../components/AppText";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import { useToast } from "../../components/Toast";
import { colors, radius, spacing } from "../../theme/colors";

function formatAddress(item) {
  const street = [item.addressLine1, item.addressLine2].filter(Boolean).join(", ");
  const cityState = [item.city, item.state].filter(Boolean).join(", ");
  const pin = item.postalCode ? ` - ${item.postalCode}` : "";
  return [street, `${cityState}${pin}`].filter(Boolean).join("\n");
}

export function SavedAddressesScreen() {
  const nav = useNavigation();
  const toast = useToast();
  const queryClient = useQueryClient();

  const {
    data: addresses = [],
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["customer", "addresses"],
    queryFn: addressApi.list,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["customer", "addresses"] });
    queryClient.invalidateQueries({ queryKey: ["customer", "profile", "dashboard"] });
  };

  const setDefaultMutation = useMutation({
    mutationFn: (id) => addressApi.setDefault(id),
    onSuccess: () => {
      invalidateAll();
      toast("Default address updated.");
    },
    onError: (err) => toast(errorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => addressApi.remove(id),
    onSuccess: () => {
      invalidateAll();
      toast("Address deleted.");
    },
    onError: (err) => toast(errorMessage(err)),
  });

  const confirmDelete = (item) => {
    Alert.alert(
      "Delete Address",
      `Remove "${item.label || "this address"}" from your saved addresses?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => deleteMutation.mutate(item.id),
        },
      ]
    );
  };

  return (
    <Screen refreshing={isRefetching} onRefresh={refetch} bottomPad={40}>
      <TopBar
        title="Saved Addresses"
        right={
          <Pressable
            onPress={() => nav.navigate("AddressForm")}
            hitSlop={8}
            style={({ pressed }) => [styles.addIconBtn, pressed && { opacity: 0.7 }]}
          >
            <Ionicons name="add" size={22} color={colors.primary} />
          </Pressable>
        }
      />

      <View style={styles.content}>
        {isLoading ? (
          <View style={styles.list}>
            <Skeleton height={120} borderRadius={radius.md} />
            <Skeleton height={120} borderRadius={radius.md} />
          </View>
        ) : isError ? (
          <ErrorState onRetry={refetch} />
        ) : addresses.length === 0 ? (
          <EmptyState
            icon="pin"
            title="No saved addresses"
            message="Add your home or work address for faster bookings and nearby salon discovery."
            actionLabel="Add Address"
            onAction={() => nav.navigate("AddressForm")}
          />
        ) : (
          <>
            <View style={styles.list}>
              {addresses.map((item) => {
                const isDefault = Boolean(item.isDefault);
                const busy =
                  (setDefaultMutation.isPending && setDefaultMutation.variables === item.id) ||
                  (deleteMutation.isPending && deleteMutation.variables === item.id);

                return (
                  <Card key={item.id} style={styles.card}>
                    <View style={styles.cardHeader}>
                      <View style={styles.labelWrap}>
                        <Ionicons name="location-outline" size={18} color={colors.primary} />
                        <AppText variant="bodyBold">{item.label || "Address"}</AppText>
                      </View>
                      {isDefault ? <Badge tone="primary" label="Default" size="sm" /> : null}
                    </View>

                    <AppText style={styles.addressText}>{formatAddress(item)}</AppText>

                    <View style={styles.actionsRow}>
                      {!isDefault ? (
                        <Button
                          title="Set Default"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onPress={() => setDefaultMutation.mutate(item.id)}
                        />
                      ) : null}

                      <Button
                        title="Edit"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onPress={() => nav.navigate("AddressForm", { address: item })}
                      />

                      <Pressable
                        onPress={() => confirmDelete(item)}
                        disabled={busy}
                        hitSlop={8}
                        style={({ pressed }) => [styles.deleteBtn, pressed && { opacity: 0.65 }]}
                      >
                        <Ionicons name="trash-outline" size={18} color={colors.rose} />
                      </Pressable>
                    </View>
                  </Card>
                );
              })}
            </View>

            <Button
              title="Add New Address"
              block
              onPress={() => nav.navigate("AddressForm")}
              style={styles.bottomBtn}
            />
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  addIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primaryTint,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
  },
  list: {
    gap: spacing.md,
  },
  card: {
    padding: spacing.lg,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  labelWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  addressText: {
    color: colors.inkSoft,
    fontSize: 13.5,
    lineHeight: 20,
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  deleteBtn: {
    marginLeft: "auto",
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.roseTint,
    alignItems: "center",
    justifyContent: "center",
  },
  bottomBtn: {
    marginTop: spacing.xl,
  },
});
