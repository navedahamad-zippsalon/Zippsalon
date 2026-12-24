import { Pressable, Text, View } from "react-native";
import { profileStyles as styles } from "./ProfileUi";

export default function ProfileMenu({ onOpen, onLogout, disabled }) {
  return <View style={styles.card}>{[["reviews", "My reviews"], ["attendance", "Attendance history"], ["bank", "Bank & UPI details"], ["logout", "Log out"]].map(([key, label]) => <Pressable key={key} accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }} onPress={() => key === "logout" ? onLogout() : onOpen(key)} style={{ paddingVertical: 12 }}><Text style={styles.text}>{label}  ›</Text></Pressable>)}</View>;
}
