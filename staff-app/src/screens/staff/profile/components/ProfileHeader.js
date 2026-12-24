import { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { getInitials } from "../../../../utils/staffFormat";
import { staffColors as colors } from "../../../../theme/staffTheme";
import AppButton from "../../../../components/AppButton";
import StatusBadge from "../../../../components/StatusBadge";
import { profileStyles as styles } from "./ProfileUi";

export default function ProfileHeader({ profile, onEdit, disabled }) {
  const [failed, setFailed] = useState(false);
  let avatar;
  try {
    const url = new URL(profile.avatar, process.env.EXPO_PUBLIC_API_URL);
    if (profile.avatar && ["http:", "https:"].includes(url.protocol)) avatar = url.href;
  } catch { /* Use initials when the photo URL is unavailable. */ }
  return <View style={[styles.card, local.card]}>
    {avatar && !failed ? <Image source={{ uri: avatar }} style={local.avatar} onError={() => setFailed(true)} accessibilityLabel="Profile photo" /> : <View style={[local.avatar, local.initials]}><Text style={local.letters}>{getInitials(profile.name)}</Text></View>}
    <Text style={local.name}>{profile.name}</Text>
    {!!profile.designation && <Text style={styles.text}>{profile.designation}</Text>}
    {!!profile.salon?.name && <Text style={styles.muted}>{profile.salon.name}</Text>}
    {!!profile.status && <StatusBadge label={profile.status.replace(/_/g, " ")} tone={profile.status === "ACTIVE" ? "green" : "muted"} />}
    <AppButton label="Edit personal details" secondary onPress={onEdit} disabled={disabled} />
  </View>;
}
const local = StyleSheet.create({
  card: { alignItems: "center", paddingVertical: 26 },
  avatar: { width: 88, height: 88, borderRadius: 44 },
  initials: { alignItems: "center", justifyContent: "center", backgroundColor: colors.primarySoft },
  letters: { color: colors.primary, fontSize: 28, fontWeight: "700" },
  name: { fontSize: 23, color: colors.text, fontWeight: "800", textAlign: "center" },
});
