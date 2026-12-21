import { useEffect, useState } from "react";
import { Text, Pressable, StyleSheet } from "react-native";
import { AuthLayout } from "../../components/AuthLayout";
import { OtpInput } from "../../components/OtpInput";
import { Button } from "../../components/Button";
import { useAuth } from "../../hooks/useAuth";
import { authApi } from "../../api/auth";
import { errorMessage } from "../../api/client";
import { colors } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

export function OtpScreen({ route, navigation }) {
  const { phone, email, mode } = route.params || {}; // mode: 'signup' | 'reset'
  const { beginOnboarding } = useAuth();
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(30);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  const verify = async () => {
    if (loading || otp.length !== 6) return;
    // setError("");
    // setLoading(true);
    // try {
    //   if (mode === "signup") {
    //     const t = await authApi.verifySignupOtp(phone, otp);
    //     await beginOnboarding(t.accessToken, t.refreshToken); // app swaps to Set password by itself
    //   } else {
    //     const r = await authApi.verifyResetOtp(phone, otp);
    //     navigation.navigate("SetPassword", { mode: "reset", resetToken: r.resetToken });
    //   }
    // } catch (e) {
    //   setError(errorMessage(e));
    //   setOtp("");
    // } finally {
    //   setLoading(false);
    // }
    navigation.navigate("ProfileSetup", { phone, email });
  };

  // verify automatically when the 6th digit arrives (typed or auto-filled from SMS)
  useEffect(() => {
    if (otp.length === 6) verify();
  }, [otp]); // eslint-disable-line react-hooks/exhaustive-deps

  const resend = async () => {
    try {
      await authApi.resendOtp(phone, mode);
      setSeconds(30);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const masked = "+91 " + phone.slice(0, 2) + "••••••" + phone.slice(-2);

  return (
    <AuthLayout title="Verify your number" subtitle={`Enter the 6-digit code sent to ${masked}`} step={mode === "signup" ? 2 : undefined}>
      <OtpInput value={otp} onChange={setOtp} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button title="Verify" block loading={loading} disabled={otp.length !== 6} onPress={verify} style={{ marginTop: 24 }} />
      <Pressable disabled={seconds > 0} onPress={resend} style={{ marginTop: 18 }}>
        <Text style={[styles.link, seconds > 0 && { color: colors.muted }]}>{seconds > 0 ? `Resend code in ${seconds}s` : "Resend code"}</Text>
      </Pressable>
      <Pressable onPress={() => navigation.goBack()} style={{ marginTop: 12 }}>
        <Text style={[styles.link, { color: colors.inkSoft }]}>Wrong number? Change it</Text>
      </Pressable>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.rose, ...fonts.bodyBold, fontSize: 12.5, marginTop: 14, textAlign: "center" },
  link: { textAlign: "center", ...fonts.bodyBold, fontSize: 13.5, color: colors.primary },
});
