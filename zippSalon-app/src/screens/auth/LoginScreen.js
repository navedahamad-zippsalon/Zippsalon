import React, { useState, useRef } from "react";
import { Text, Pressable, StyleSheet, ActivityIndicator } from "react-native";
import { AuthLayout } from "../../components/AuthLayout";
import { TextField } from "../../components/TextField";
import { Button } from "../../components/Button";
import { useAuth } from "../../hooks/useAuth";
import { authApi } from "../../api/auth";
import { errorMessage } from "../../api/client";
import { isPhone, isEmail, cleanPhone } from "../../utils/validate";
import { colors } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

export function LoginScreen({ navigation }) {
  const { signIn } = useAuth();
  const passwordRef = useRef(null);

  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);

  // Clear errors when the user types
  const handleIdChange = (text) => {
    setId(text);
    if (error) setError("");
  };

  const handlePwChange = (text) => {
    setPw(text);
    if (error) setError("");
  };

  const login = async () => {
    const raw = id.trim();
    if (!raw) return setError("Please enter your registered mobile number or email");

    const clean = cleanPhone(raw);
    const isPhoneNumber = isPhone(clean) || /^\d{10}$/.test(raw.replace(/[\s().-]/g, ""));
    const isEmailAddress = isEmail(raw.toLowerCase());

    if (!isPhoneNumber && !isEmailAddress) {
      return setError("Please enter a valid 10-digit mobile number or email address");
    }
    if (pw.length < 1) {
      return setError("Please enter your password");
    }

    setError("");
    setLoading(true);

    try {
      const data = await authApi.login(raw, pw);
      await signIn(data.token, data.user);
      navigation?.reset?.({
        index: 0,
        routes: [{ name: "Main" }],
      });
    } catch (e) {
      if (e?.response?.status === 401 || e?.response?.status === 400) {
        setError(e?.response?.data?.message || "Incorrect mobile number/email or password");
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setLoading(false);
    }
  };

  const forgot = async () => {
    if (forgotLoading || loading) return;

    const phone = cleanPhone(id.trim());
    if (!isPhone(phone)) {
      return setError("Enter your 10-digit mobile number above, then tap Forgot password");
    }

    setError("");
    setForgotLoading(true);

    try {
      await authApi.forgot(phone);
      navigation.navigate("Otp", { phone, mode: "reset" });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to book your next appointment." canGoBack={false}>
      <TextField
        label="Mobile number or email"
        placeholder="e.g. 9876543210 or name@mail.com"
        value={id}
        onChangeText={handleIdChange}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        blurOnSubmit={false}
      />

      <TextField
        ref={passwordRef}
        label="Password"
        placeholder="Enter your password"
        password
        value={pw}
        onChangeText={handlePwChange}
        autoCapitalize="none"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={login}
      />

      {/* Forgot Password Link */}
      <Pressable onPress={forgot} disabled={forgotLoading} hitSlop={8} style={styles.forgotBtn}>
        {forgotLoading ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={styles.forgot}>Forgot password?</Text>}
      </Pressable>

      {/* Error Banner */}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {/* Submit Button */}
      <Button title="Log in" block loading={loading} disabled={loading || forgotLoading} onPress={login} />

      {/* Switch to SignUp */}
      <Pressable onPress={() => navigation.navigate("SignUp")} hitSlop={8} style={styles.linkContainer}>
        <Text style={styles.link}>
          New to ZippSalon? <Text style={{ color: colors.primary }}>Create an account</Text>
        </Text>
      </Pressable>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  forgotBtn: {
    alignSelf: "flex-end",
    marginTop: -4,
    marginBottom: 16,
    paddingVertical: 4,
  },
  forgot: {
    ...fonts.bodyBold,
    fontSize: 12.5,
    color: colors.primary,
  },
  error: {
    color: colors.rose,
    ...fonts.bodyBold,
    fontSize: 12.5,
    marginBottom: 12,
    textAlign: "center",
  },
  linkContainer: {
    marginTop: 24,
    paddingVertical: 8,
  },
  link: {
    textAlign: "center",
    ...fonts.bodyBold,
    fontSize: 13.5,
    color: colors.inkSoft,
  },
});
