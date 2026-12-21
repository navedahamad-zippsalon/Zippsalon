import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { addressApi } from "../../api/addresses";
import { errorMessage } from "../../api/client";
import { useCurrentAddress } from "../../hooks/useCurrentAddress";
import { Screen } from "../../components/Screen";
import { TopBar } from "../../components/TopBar";
import { TextField } from "../../components/TextField";
import { Chip } from "../../components/Chip";
import { Button } from "../../components/Button";
import { AppText } from "../../components/AppText";
import { useToast } from "../../components/Toast";
import { colors, radius, spacing } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

const LABEL_OPTIONS = ["Home", "Work", "Other"];

export function AddressFormScreen() {
  const nav = useNavigation();
  const route = useRoute();
  const toast = useToast();
  const queryClient = useQueryClient();

  const existing = route.params?.address || null;
  const isEditing = Boolean(existing?.id);

  const [label, setLabel] = useState(existing?.label || "Home");
  const [addressLine1, setAddressLine1] = useState(existing?.addressLine1 || "");
  const [addressLine2, setAddressLine2] = useState(existing?.addressLine2 || "");
  const [city, setCity] = useState(existing?.city || "");
  const [stateName, setStateName] = useState(existing?.state || "");
  const [postalCode, setPostalCode] = useState(existing?.postalCode || "");
  const [isDefault, setIsDefault] = useState(Boolean(existing?.isDefault));
  const [errors, setErrors] = useState({});

  const { locLoading, locError, clearLocError, fetchCurrentAddress } = useCurrentAddress();

  const saveMutation = useMutation({
    mutationFn: (payload) =>
      isEditing ? addressApi.update(existing.id, payload) : addressApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer", "addresses"] });
      queryClient.invalidateQueries({ queryKey: ["customer", "profile", "dashboard"] });
      toast(isEditing ? "Address updated." : "Address added.");
      nav.goBack();
    },
    onError: (err) => toast(errorMessage(err)),
  });

  const handleUseCurrentLocation = async () => {
    clearLocError();
    setErrors((prev) => ({ ...prev, addressLine1: null, city: null, stateName: null, postalCode: null }));
    const found = await fetchCurrentAddress();
    if (found) {
      setAddressLine1(found.street);
      setCity(found.city);
      setStateName(found.state);
      setPostalCode(found.postalCode);
    }
  };

  const handleSave = () => {
    const nextErrors = {};
    if (!addressLine1.trim() || addressLine1.trim().length < 2) {
      nextErrors.addressLine1 = "Enter your street, area or landmark";
    }
    if (!city.trim() || city.trim().length < 2) {
      nextErrors.city = "Enter your city";
    }
    if (!stateName.trim() || stateName.trim().length < 2) {
      nextErrors.stateName = "Enter your state";
    }
    if (!/^\d{6}$/.test(postalCode.trim())) {
      nextErrors.postalCode = "Enter 6-digit pincode";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = {
      label: label.trim() || "Home",
      addressLine1: addressLine1.trim(),
      ...(addressLine2.trim() ? { addressLine2: addressLine2.trim() } : { addressLine2: null }),
      city: city.trim(),
      state: stateName.trim(),
      country: existing?.country || "India",
      postalCode: postalCode.trim(),
      isDefault,
    };

    saveMutation.mutate(payload);
  };

  return (
    <Screen bottomPad={40}>
      <TopBar title={isEditing ? "Edit Address" : "Add Address"} />

      <View style={styles.content}>
        <View style={styles.sectionHeader}>
          <AppText variant="bodyBold">Label</AppText>
          <Pressable
            onPress={handleUseCurrentLocation}
            disabled={locLoading}
            style={styles.locationPill}
            hitSlop={8}
          >
            {locLoading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <>
                <Ionicons name="location-outline" size={15} color={colors.primary} />
                <Text style={styles.locationPillText}>Use current location</Text>
              </>
            )}
          </Pressable>
        </View>

        <View style={styles.chipsRow}>
          {LABEL_OPTIONS.map((opt) => (
            <Chip
              key={opt}
              label={opt}
              on={label === opt}
              onPress={() => setLabel(opt)}
            />
          ))}
        </View>

        {locError ? <Text style={styles.err}>{locError}</Text> : null}

        <TextField
          label="Street, area or landmark *"
          placeholder="e.g. 24 MG Road, Indiranagar"
          value={addressLine1}
          onChangeText={setAddressLine1}
          autoCapitalize="words"
          error={errors.addressLine1}
        />

        <TextField
          label="Apartment, floor or suite (optional)"
          placeholder="e.g. Flat 3B"
          value={addressLine2}
          onChangeText={setAddressLine2}
          autoCapitalize="words"
        />

        <TextField
          label="City *"
          placeholder="e.g. Bengaluru"
          value={city}
          onChangeText={setCity}
          autoCapitalize="words"
          error={errors.city}
        />

        <View style={styles.row}>
          <TextField
            label="State *"
            placeholder="e.g. Karnataka"
            value={stateName}
            onChangeText={setStateName}
            autoCapitalize="words"
            error={errors.stateName}
            containerStyle={{ flex: 1 }}
          />
          <TextField
            label="Pincode *"
            placeholder="560001"
            value={postalCode}
            onChangeText={(val) => setPostalCode(val.replace(/\D/g, "").slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            error={errors.postalCode}
            containerStyle={{ width: 125 }}
          />
        </View>

        <View style={styles.defaultRow}>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyBold">Set as default address</AppText>
            <AppText variant="small">Used for nearby salon suggestions and quick checkout</AppText>
          </View>
          <Switch
            value={isDefault}
            onValueChange={setIsDefault}
            trackColor={{ false: colors.line, true: colors.primary }}
            thumbColor={colors.white}
            ios_backgroundColor={colors.line}
          />
        </View>

        <Button
          title={isEditing ? "Save Changes" : "Save Address"}
          block
          loading={saveMutation.isPending}
          onPress={handleSave}
          style={styles.saveBtn}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  locationPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryTint,
  },
  locationPillText: {
    ...fonts.bodyBold,
    fontSize: 12,
    color: colors.primary,
  },
  chipsRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  row: {
    flexDirection: "row",
    gap: spacing.md,
  },
  defaultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    marginTop: spacing.xs,
  },
  saveBtn: {
    marginTop: spacing.xl,
  },
  err: {
    ...fonts.body,
    fontSize: 12,
    color: colors.rose,
    marginBottom: spacing.sm,
  },
});
