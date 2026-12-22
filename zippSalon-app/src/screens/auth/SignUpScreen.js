import { useState } from "react";
import { View, Text, Pressable, Linking, StyleSheet } from "react-native";
import { AuthLayout } from "../../components/AuthLayout";
import { TextField } from "../../components/TextField";
import { Button } from "../../components/Button";
import { authApi } from "../../api/auth";
import { errorMessage } from "../../api/client";
import { isPhone, isEmail } from "../../utils/validate";
import { colors } from "../../theme/colors";
import { fonts } from "../../theme/fonts";
import { LINKS } from "../../constants/links";

export function SignUpScreen({ navigation }) {
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const e = {};
    const cleanNumber = phone.replace(/\D/g, "");

    // 1. Local Field Validation
    if (!cleanNumber || cleanNumber.length !== 10) {
      e.phone = "Please enter a valid 10-digit mobile number";
    }
    if (email.trim() && !isEmail(email.trim().toLowerCase())) {
      e.email = "Please enter a valid email address";
    }

    setErrors(e);
    if (Object.keys(e).length > 0) return;

    setLoading(true);
    setErrors({});

    try {
      // 2. Call backend endpoint to request OTP
      await authApi.requestWhatsappOtp(cleanNumber);

      // 3. Navigate to OTP screen if successful
      navigation.navigate("Otp", {
        phone: cleanNumber,
        email: email.trim(),
        mode: "signup",
      });
    } catch (err) {
      // 4. Capture EXACT error from backend / network
      const status = err?.response?.status;
      const code = err?.response?.data?.code;
      const backendMsg = err?.response?.data?.message;

      let displayError = "";
      if (code === "CUSTOMER_NOT_FOUND") {
        displayError = "Backend: No registered customer found for this number (OTP endpoint requires an existing customer). Tap below to continue to Profile Setup.";
      } else if (code === "WHATSAPP_CONFIGURATION_NOT_FOUND") {
        displayError = "Backend Error [500]: WhatsApp gateway is not configured on the server (WHATSAPP_CONFIGURATION_NOT_FOUND).";
      } else if (status === 409) {
        displayError = "This mobile number is already registered. Please go to Login.";
      } else if (backendMsg) {
        displayError = `Server Error (${status || "Error"}): ${backendMsg}`;
      } else if (err?.message) {
        displayError = `Error: ${err.message}`;
      } else {
        displayError = "Failed to send OTP. Please check your backend connection.";
      }

      setErrors({ form: displayError, canBypass: code === "CUSTOMER_NOT_FOUND" || code === "WHATSAPP_CONFIGURATION_NOT_FOUND" });
    } finally {
      setLoading(false);
    }
  };

  const handleContinueAnyway = () => {
    const cleanNumber = phone.replace(/\D/g, "");
    navigation.navigate("Otp", {
      phone: cleanNumber || "9876543210",
      email: email.trim() || `${cleanNumber || "test"}@zippsalon.com`,
      mode: "signup",
    });
  };

  return (
    <AuthLayout title="Create your account" subtitle="We will text you a 6-digit code to verify your number or email." step={1}>
      <TextField
        label="Mobile number"
        prefix="+91"
        keyboardType="number-pad"
        maxLength={10}
        placeholder="10-digit number"
        value={phone}
        onChangeText={(t) => {
          setPhone(t.replace(/\D/g, ""));
          if (errors.phone || errors.form) setErrors({});
        }}
        error={errors.phone}
        textContentType="telephoneNumber"
      />
      <TextField
        label="Email"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="you@example.com"
        value={email}
        onChangeText={(t) => {
          setEmail(t);
          if (errors.email || errors.form) setErrors({});
        }}
        error={errors.email}
        textContentType="emailAddress"
      />
      {errors.form ? (
        <View style={styles.errorBox}>
          <Text style={styles.formError}>{errors.form}</Text>
          {errors.canBypass ? (
            <Pressable onPress={handleContinueAnyway} style={styles.bypassBtn}>
              <Text style={styles.bypassText}>Continue to Setup Profile without OTP</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <Button title="Send OTP" block loading={loading} onPress={submit} />
      <Text style={styles.terms}>
        By continuing you agree to our{" "}
        <Text style={styles.termsLink} onPress={() => Linking.openURL(LINKS.terms)}>
          Terms of Service
        </Text>{" "}
        and{" "}
        <Text style={styles.termsLink} onPress={() => Linking.openURL(LINKS.privacy)}>
          Privacy Policy
        </Text>
        .
      </Text>
      <Pressable onPress={() => navigation.navigate("Login")} style={{ marginTop: 18 }}>
        <Text style={styles.link}>
          Already have an account? <Text style={{ color: colors.primary }}>Log in</Text>
        </Text>
      </Pressable>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  errorBox: {
    backgroundColor: "#FFF1F2",
    borderRadius: 8,
    padding: 10,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#FECDD3",
  },
  formError: {
    color: colors.rose,
    ...fonts.bodyBold,
    fontSize: 12.5,
    lineHeight: 18,
  },
  bypassBtn: {
    marginTop: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    backgroundColor: "#FFE4E6",
    borderRadius: 6,
    alignSelf: "flex-start",
  },
  bypassText: {
    ...fonts.bodyBold,
    fontSize: 12,
    color: colors.primary,
  },
  termsLink: { color: colors.primary, textDecorationLine: "underline" },
  terms: { textAlign: "center", ...fonts.body, fontSize: 11.5, color: colors.muted, marginTop: 14, lineHeight: 17 },
  link: { textAlign: "center", ...fonts.bodyBold, fontSize: 13.5, color: colors.inkSoft },
});
