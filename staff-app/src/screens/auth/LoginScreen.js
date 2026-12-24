import { useState } from "react";
import { login } from "../../api/auth";
import { useAuth } from "../../hooks/useAuth";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

export default function LoginScreen() {
  const [selectedRole, setSelectedRole] = useState("STAFF");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { completeSignIn } = useAuth();

  const isOwner = selectedRole === "OWNER";
  const roleLabel = isOwner ? "Owner" : "Staff";

  function handleRoleChange(role) {
    setSelectedRole(role);
    setError("");
  }

  function handleTogglePassword() {
    setShowPassword(!showPassword);
  }

  async function handleSignIn() {
    if (isSubmitting) {
      return;
    }

    setError("");

    if (identifier.trim() === "") {
      setError("Enter your email or mobile number.");
      return;
    }

    if (password.trim() === "") {
      setError("Enter your password.");
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await login(identifier, password);

      // Validate the selected app experience against the account's actual roles.
      const requiredRole = isOwner ? "VENDOR" : "STAFF";
      const userRoles = result.user.roles;

      if (!userRoles.includes(requiredRole)) {
        setError(`This account does not have ${roleLabel} access. Select the correct account type.`);
        return;
      }
      await completeSignIn(result, selectedRole);

      // Navigation will be connected after shared authentication state is available.
    } catch (requestError) {
      const backendMessage = requestError.response?.data?.message;

      if (backendMessage) {
        setError(backendMessage);
      } else {
        setError("Unable to sign in. try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.brandRow}>
          <View style={styles.logo}>
            <Text style={styles.logoText}>Z</Text>
          </View>

          <View>
            <Text style={styles.brandName}>ZippSalon</Text>
            <Text style={styles.brandSubtitle}>Partner app</Text>
          </View>
        </View>

        <Text style={styles.headline}>Run your salon,{"\n"}right from your pocket.</Text>

        <View style={styles.roleSwitch}>
          <Pressable style={[styles.roleButton, isOwner && styles.selectedRoleButton]} onPress={() => handleRoleChange("OWNER")} accessibilityRole="tab" accessibilityState={{ selected: isOwner }}>
            <Text style={[styles.roleText, isOwner && styles.selectedRoleText]}>Salon Owner</Text>
          </Pressable>

          <Pressable style={[styles.roleButton, !isOwner && styles.selectedRoleButton]} onPress={() => handleRoleChange("STAFF")} accessibilityRole="tab" accessibilityState={{ selected: !isOwner }}>
            <Text style={[styles.roleText, !isOwner && styles.selectedRoleText]}>Staff</Text>
          </Pressable>
        </View>

        <Text style={styles.label}>Email or mobile number</Text>

        <TextInput
          style={styles.input}
          value={identifier}
          onChangeText={setIdentifier}
          placeholder="Enter email or mobile number"
          placeholderTextColor="#8B8B98"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          accessibilityLabel="Email or mobile number"
        />

        <Text style={styles.label}>Password</Text>

        <View style={styles.passwordRow}>
          <TextInput
            style={styles.passwordInput}
            value={password}
            onChangeText={setPassword}
            placeholder="Enter password"
            placeholderTextColor="#8B8B98"
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            returnKeyType="go"
            onSubmitEditing={handleSignIn}
            accessibilityLabel="Password"
          />

          <Pressable style={styles.showButton} onPress={handleTogglePassword} accessibilityRole="button" accessibilityLabel={showPassword ? "Hide password" : "Show password"}>
            <Text style={styles.showText}>{showPassword ? "Hide" : "Show"}</Text>
          </Pressable>
        </View>

        {error !== "" && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}

        <Pressable
          style={[styles.signInButton, isSubmitting && styles.disabledButton]}
          onPress={handleSignIn}
          disabled={isSubmitting}
          accessibilityRole="button"
          accessibilityState={{
            disabled: isSubmitting,
            busy: isSubmitting,
          }}
        >
          <Text style={styles.signInText}>{isSubmitting ? "Signing in..." : `Sign in as ${roleLabel}`}</Text>

          {isSubmitting ? <ActivityIndicator size="small" color="#C8F560" /> : <Text style={styles.arrow}>→</Text>}
        </Pressable>

        <Text style={styles.footer}>{isOwner ? "Manage your team, bookings and salon performance." : "View your appointments, schedule and earnings."}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#FAFAFC",
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 64,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 36,
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: "#C8F560",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  logoText: {
    color: "#12121C",
    fontSize: 26,
    fontWeight: "800",
  },
  brandName: {
    color: "#12121C",
    fontSize: 22,
    fontWeight: "800",
  },
  brandSubtitle: {
    color: "#747483",
    fontSize: 13,
    marginTop: 2,
  },
  headline: {
    color: "#12121C",
    fontSize: 30,
    fontWeight: "800",
    lineHeight: 39,
    marginBottom: 24,
  },
  roleSwitch: {
    flexDirection: "row",
    backgroundColor: "#ECECF2",
    borderRadius: 14,
    padding: 5,
    marginBottom: 24,
  },
  roleButton: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 13,
    borderRadius: 10,
  },
  selectedRoleButton: {
    backgroundColor: "#FFFFFF",
  },
  roleText: {
    color: "#747483",
    fontSize: 14,
    fontWeight: "600",
  },
  selectedRoleText: {
    color: "#12121C",
    fontWeight: "800",
  },
  label: {
    color: "#12121C",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 9,
  },
  input: {
    backgroundColor: "#FFFFFF",
    borderColor: "#E4E4EC",
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    color: "#12121C",
    fontSize: 15,
    marginBottom: 20,
  },
  passwordRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderColor: "#E4E4EC",
    borderWidth: 1,
    borderRadius: 14,
  },
  passwordInput: {
    flex: 1,
    padding: 16,
    color: "#12121C",
    fontSize: 15,
  },
  showButton: {
    padding: 16,
  },
  showText: {
    color: "#5B3DF5",
    fontSize: 13,
    fontWeight: "700",
  },
  error: {
    color: "#C62828",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 12,
  },
  signInButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#12121C",
    borderRadius: 14,
    padding: 17,
    marginTop: 22,
  },
  signInText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  disabledButton: {
    opacity: 0.6,
  },
  arrow: {
    color: "#C8F560",
    fontSize: 22,
  },
  footer: {
    color: "#747483",
    textAlign: "center",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 20,
  },
});
