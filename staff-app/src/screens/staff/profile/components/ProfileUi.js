import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AppButton from "../../../../components/AppButton";
import RequestFeedback from "../../../../components/RequestFeedback";
import { staffColors as colors } from "../../../../theme/staffTheme";
import { present } from "../utils/profileHelpers";

export const profileStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 16, paddingBottom: 40 },
  card: { backgroundColor: colors.surface, padding: 18, borderRadius: 20, gap: 14, borderWidth: 1, borderColor: colors.border },
  heading: { fontSize: 18, fontWeight: "700", color: colors.text },
  text: { color: colors.text, fontSize: 14, lineHeight: 21 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  label: { color: colors.muted, fontSize: 12 },
  row: { gap: 5 },
  input: { backgroundColor: colors.surface, color: colors.text, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, minHeight: 48, fontSize: 15 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  selected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, gap: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
});

export function ProfileRow({ label, value }) {
  if (!present(value)) return null;
  return <View style={profileStyles.row}><Text style={profileStyles.label}>{label}</Text><Text selectable style={profileStyles.text}>{String(value)}</Text></View>;
}
export function ProfileField({ label, ...props }) {
  return <View style={profileStyles.row}><Text style={profileStyles.label}>{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} style={profileStyles.input} {...props} /></View>;
}
export function ProfileChoices({ label, values, value, onChange, disabled }) {
  return <View style={profileStyles.row}><Text style={profileStyles.label}>{label}</Text><View style={profileStyles.chips}>{values.map((choice) => <Pressable key={choice} accessibilityRole="button" accessibilityState={{ selected: value === choice, disabled }} disabled={disabled} onPress={() => onChange(choice)} style={[profileStyles.chip, value === choice && profileStyles.selected]}><Text style={profileStyles.text}>{choice.charAt(0) + choice.slice(1).toLowerCase()}</Text></Pressable>)}</View></View>;
}
export function ProfileSectionState({ loading, error, onRetry, children }) {
  if (loading) return <ActivityIndicator size="large" color={colors.primary} />;
  if (error) return <RequestFeedback title="Unable to load" message={error} onRetry={onRetry} />;
  return children;
}
export function ProfileModal({ title, busy, onClose, children }) {
  return <Modal visible animationType="slide" onRequestClose={() => !busy && onClose()}><SafeAreaView style={profileStyles.safe}>
    <KeyboardAvoidingView style={profileStyles.safe} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={profileStyles.header}><Text style={[profileStyles.heading, { flex: 1 }]}>{title}</Text><AppButton label="Close" secondary disabled={Boolean(busy)} onPress={onClose} /></View>
      <ScrollView contentContainerStyle={profileStyles.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView></Modal>;
}
