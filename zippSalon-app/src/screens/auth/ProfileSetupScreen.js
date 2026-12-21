import React, { useState } from "react";
import { View, Text, Pressable, Platform, StyleSheet, ActivityIndicator } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";

import { AuthLayout } from "../../components/AuthLayout";
import { TextField } from "../../components/TextField";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useAuth } from "../../hooks/useAuth";
import { useCurrentAddress } from "../../hooks/useCurrentAddress";
import { authApi } from "../../api/auth";
import { errorMessage, api } from "../../api/client";
import { ageFrom, MIN_AGE, toISODate } from "../../utils/validate";
import { colors } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

export function ProfileSetupScreen({ route, navigation }) {
  const { phone, email } = route?.params || {};
  const { signIn, finish } = useAuth();

  // Basic Info
  const [name, setName] = useState("");
  const [dob, setDob] = useState(null);
  const [showPicker, setShowPicker] = useState(false);

  // Structured Address States & Location Loader
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const { locLoading, locError, clearLocError, fetchCurrentAddress } = useCurrentAddress();

  // 2. Password States
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  // Fetch Location Automatically
  const handleUseCurrentLocation = async () => {
    clearLocError();
    setErrors((prev) => ({ ...prev, location: null, street: null, city: null, stateName: null, postalCode: null }));
    const found = await fetchCurrentAddress();
    if (found) {
      setStreet(found.street);
      setCity(found.city);
      setStateName(found.state);
      setPostalCode(found.postalCode);
    }
  };

  const submit = async () => {
    const e = {};

    // Validate Name & DOB
    if (name.trim().length < 2) e.name = "Please enter your full name";
    if (!dob) e.dob = "Select your date of birth";
    else if (ageFrom(dob) < MIN_AGE) e.dob = `You must be at least ${MIN_AGE} years old`;

    // Validate Address Fields
    if (street.trim().length < 2) e.street = "Enter your street or area";
    if (city.trim().length < 2) e.city = "Enter your city";
    if (stateName.trim().length < 2) e.stateName = "Enter your state";
    if (!/^\d{6}$/.test(postalCode.trim())) e.postalCode = "Enter 6-digit pincode";

    // Validate Password
    if (password.length < 6) e.password = "Password must be at least 6 characters";
    if (password !== confirmPassword) e.confirmPassword = "Passwords do not match";

    setErrors(e);
    if (Object.keys(e).length) return;

    setLoading(true);
    try {
      const nameParts = name.trim().split(" ");
      const firstName = nameParts[0] || "Customer";
      const lastName = nameParts.slice(1).join(" ") || undefined;

      const userEmail = email || `${phone}@zippsalon.com`;
      const userPhone = phone || "9999999999";

      // 1. Create account on backend
      await authApi.register({
        firstName,
        lastName,
        email: userEmail,
        phone: userPhone,
        countryCode: "+91",
        password,
      });

      // 2. Immediately log in to get session token
      const loginData = await authApi.login(userEmail, password);

      // 3. Complete profile details so backend doesn't block home feed with 403 PROFILE_INCOMPLETE
      try {
        const isoDob = dob ? toISODate(dob) : "2000-01-01";
        await api.put("/customer/me", {
          firstName,
          lastName: lastName || "Customer",
          dob: isoDob,
          gender: "OTHER",
        }, { headers: { Authorization: `Bearer ${loginData.token}` } });

        await api.post("/customer/addresses", {
          label: "Home",
          addressLine1: street.trim(),
          city: city.trim(),
          state: stateName.trim(),
          country: "India",
          postalCode: postalCode.trim(),
          isDefault: true,
        }, { headers: { Authorization: `Bearer ${loginData.token}` } });
      } catch (profileErr) {
        console.warn("Profile onboarding warning:", profileErr?.response?.data || profileErr?.message);
      }

      // 4. Set auth state (App.js automatically switches to Main)
      await signIn(loginData.token, loginData.user);
    } catch (err) {
      setErrors({ form: errorMessage(err) });
    } finally {
      setLoading(false);
    }
  };

  const dobText = dob ? dob.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "Select date";

  return (
    <AuthLayout title="Complete your profile" subtitle="Set up your account details and password." step={3} canGoBack={false}>
      {/* --- Full Name --- */}
      <TextField label="Full name" value={name} onChangeText={setName} autoCapitalize="words" placeholder="Enter your full name" error={errors.name} textContentType="name" />

      {/* --- Date of Birth --- */}
      <Text style={styles.label}>Date of birth</Text>
      <Pressable onPress={() => setShowPicker(true)} style={[styles.dob, !!errors.dob && { borderColor: colors.rose }]}>
        <Icon name="calendar" size={20} color={colors.primary} />
        <Text style={[styles.dobText, !dob && { color: colors.muted }]}>{dobText}</Text>
      </Pressable>
      {errors.dob ? <Text style={styles.err}>{errors.dob}</Text> : null}

      {showPicker && (
        <DateTimePicker
          value={dob ?? new Date(2000, 0, 1)}
          mode="date"
          maximumDate={new Date()}
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(_, d) => {
            if (Platform.OS !== "ios") setShowPicker(false);
            if (d) setDob(d);
          }}
        />
      )}

      {/* --- Structured Address Inputs with GPS Auto-Fill --- */}
      <View style={styles.sectionHeader}>
        <Text style={styles.label}>Address</Text>
        <Pressable onPress={handleUseCurrentLocation} disabled={locLoading} style={styles.locationPill} hitSlop={8}>
          {locLoading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <>
              <Ionicons name="location-outline" size={15} color={colors.primary} />
              <Text style={styles.locationPillText}>Use Current Location</Text>
            </>
          )}
        </Pressable>
      </View>

      {errors.location || locError ? <Text style={styles.err}>{errors.location || locError}</Text> : null}

      <TextField
        placeholder="Street, area or landmark"
        value={street}
        onChangeText={setStreet}
        autoCapitalize="words"
        error={errors.street}
      />
      <TextField
        placeholder="City (e.g. Noida)"
        value={city}
        onChangeText={setCity}
        autoCapitalize="words"
        error={errors.city}
      />
      <View style={styles.row}>
        <TextField
          placeholder="State"
          value={stateName}
          onChangeText={setStateName}
          autoCapitalize="words"
          error={errors.stateName}
          containerStyle={{ flex: 1 }}
        />
        <TextField
          placeholder="Pincode"
          value={postalCode}
          onChangeText={(val) => setPostalCode(val.replace(/\D/g, "").slice(0, 6))}
          keyboardType="number-pad"
          maxLength={6}
          error={errors.postalCode}
          containerStyle={{ width: 120 }}
        />
      </View>

      {/* --- Password Section --- */}
      <Text style={[styles.label, { marginTop: 12 }]}>Set Account Password *</Text>
      <TextField placeholder="Create password (min. 6 characters)" value={password} onChangeText={setPassword} password error={errors.password} />
      <TextField placeholder="Confirm password" value={confirmPassword} onChangeText={setConfirmPassword} password error={errors.confirmPassword} />

      {errors.form ? <Text style={styles.err}>{errors.form}</Text> : null}

      <Button title="Finish & Get Started" block loading={loading} onPress={submit} style={{ marginTop: 16 }} />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  label: {
    ...fonts.bodyBold,
    fontSize: 12.5,
    color: colors.inkSoft,
    marginBottom: 6,
  },
  dob: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 14,
    paddingVertical: 15,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  dobText: {
    ...fonts.bodyBold,
    fontSize: 15,
    color: colors.ink,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
    marginBottom: 4,
  },
  row: {
    flexDirection: "row",
    gap: 10,
  },
  locationPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: colors.primaryTint,
  },
  locationPillText: {
    ...fonts.bodyBold,
    fontSize: 11.5,
    color: colors.primary,
  },
  err: {
    ...fonts.body,
    fontSize: 12,
    color: colors.rose,
    marginTop: 4,
    marginBottom: 10,
  },
});
