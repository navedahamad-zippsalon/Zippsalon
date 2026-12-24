import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AppButton from "../../../../components/AppButton";
import { staffColors as colors } from "../../../../theme/staffTheme";

export default function PortfolioModal({ title, busy, onClose, children }) {
  return <Modal visible animationType="slide" onRequestClose={() => !busy && onClose()}>
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}><Text style={styles.title}>{title}</Text><AppButton label="Close" secondary disabled={Boolean(busy)} onPress={onClose} /></View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { padding: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { color: colors.text, fontSize: 21, fontWeight: "700" },
  content: { padding: 20, gap: 16, paddingBottom: 40 },
});
