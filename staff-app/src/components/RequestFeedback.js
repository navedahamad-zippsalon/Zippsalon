import { StyleSheet, Text, View } from "react-native";
import HomeButton from "./AppButton";
import { staffColors as colors } from "../theme/staffTheme";

export default function HomeFeedback({ title, message, onRetry, disabled }) {
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {onRetry && <HomeButton label="Retry" onPress={onRetry} disabled={disabled} secondary />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, backgroundColor: colors.amberSoft, borderRadius: 16, gap: 12, marginBottom: 14 },
  title: { fontSize: 14, fontWeight: "700", color: colors.text },
  message: { fontSize: 13, lineHeight: 20, color: colors.muted },
});
