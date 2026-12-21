import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { Ionicons } from "@expo/vector-icons";
import { authApi } from "../../api/auth";
import { errorMessage } from "../../api/client";
import { useAuth } from "../../hooks/useAuth";
import { Screen } from "../../components/Screen";
import { TopBar } from "../../components/TopBar";
import { Avatar } from "../../components/Avatar";
import { TextField } from "../../components/TextField";
import { Button } from "../../components/Button";
import { AppText } from "../../components/AppText";
import { useToast } from "../../components/Toast";
import { colors, spacing } from "../../theme/colors";

export function EditProfileScreen() {
  const nav = useNavigation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user, setUser } = useAuth();
  const dashboard = queryClient.getQueryData(["customer", "profile", "dashboard"]);
  const baseCustomer = { ...(dashboard?.customer || {}), ...(user || {}) };

  const [firstName, setFirstName] = useState(baseCustomer?.firstName || "");
  const [lastName, setLastName] = useState(baseCustomer?.lastName || "");
  const [email, setEmail] = useState(baseCustomer?.email || "");
  const [phone, setPhone] = useState(baseCustomer?.phone || "");
  const [avatarUri, setAvatarUri] = useState(baseCustomer?.avatar || null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});

  const fullName = `${firstName} ${lastName}`.trim() || "User";

  const handlePickAvatar = async () => {
    if (uploading || saving) return;

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        "Photo Permission Needed",
        "Please allow photo library access in your device settings to update your profile picture."
      );
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: false,
      quality: 0.9,
    });

    if (res.canceled || !res.assets?.[0]?.uri) return;

    const previousAvatar = avatarUri;
    setUploading(true);
    try {
      const compressed = await ImageManipulator.manipulateAsync(
        res.assets[0].uri,
        [{ resize: { width: 512 } }],
        { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG }
      );
      setAvatarUri(compressed.uri);
      const uploadedUrl = await authApi.uploadAvatar(compressed.uri);
      if (!uploadedUrl) {
        throw new Error("Upload did not return a file URL.");
      }
      setAvatarUri(uploadedUrl);
      await setUser({ ...baseCustomer, avatar: uploadedUrl });
      toast("Photo updated.");
    } catch (err) {
      setAvatarUri(previousAvatar);
      toast(errorMessage(err) || "Could not upload photo. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    const nextErrors = {};
    if (firstName.trim().length < 2) {
      nextErrors.firstName = "First name must be at least 2 characters";
    }
    if (lastName.trim().length > 0 && lastName.trim().length < 2) {
      nextErrors.lastName = "Last name must be at least 2 characters";
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = "Enter a valid email address";
    }
    if (phone.trim() && phone.replace(/\D/g, "").length < 10) {
      nextErrors.phone = "Enter a valid 10-digit phone number";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const payload = {
        firstName: firstName.trim(),
        lastName: lastName.trim() || null,
        ...(avatarUri ? { avatar: avatarUri } : {}),
      };

      const updated = await authApi.updateProfile(payload);
      const nextUser = {
        ...user,
        ...(updated || {}),
        firstName: payload.firstName,
        lastName: payload.lastName,
        ...(avatarUri ? { avatar: avatarUri } : {}),
      };

      await setUser(nextUser);
      queryClient.invalidateQueries({ queryKey: ["customer", "profile", "dashboard"] });
      toast("Profile updated.");
      nav.goBack();
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen bottomPad={40}>
      <TopBar title="Edit Profile" />

      <View style={styles.content}>
        <View style={styles.avatarSection}>
          <Pressable onPress={handlePickAvatar} disabled={uploading} style={styles.avatarWrap}>
            <Avatar uri={avatarUri} name={fullName} size={92} />
            <View style={styles.cameraBadge}>
              {uploading ? (
                <ActivityIndicator size="small" color={colors.white} />
              ) : (
                <Ionicons name="camera" size={16} color={colors.white} />
              )}
            </View>
          </Pressable>
          <Pressable onPress={handlePickAvatar} disabled={uploading} hitSlop={8}>
            <AppText variant="bodyBold" style={styles.changePhotoText}>
              {uploading ? "Uploading photo..." : "Change Profile Photo"}
            </AppText>
          </Pressable>
        </View>

        <TextField
          label="First Name *"
          placeholder="Enter first name"
          value={firstName}
          onChangeText={setFirstName}
          autoCapitalize="words"
          error={errors.firstName}
        />

        <TextField
          label="Last Name"
          placeholder="Enter last name"
          value={lastName}
          onChangeText={setLastName}
          autoCapitalize="words"
          error={errors.lastName}
        />

        <TextField
          label="Email"
          placeholder="you@example.com"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          error={errors.email}
        />

        <TextField
          label="Phone Number"
          placeholder="10-digit mobile number"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          error={errors.phone}
        />

        <Button
          title="Save Changes"
          block
          loading={saving}
          disabled={uploading}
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
  avatarSection: {
    alignItems: "center",
    marginBottom: spacing.xl,
  },
  avatarWrap: {
    position: "relative",
  },
  cameraBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  changePhotoText: {
    color: colors.primary,
    marginTop: spacing.sm,
  },
  saveBtn: {
    marginTop: spacing.lg,
  },
});
