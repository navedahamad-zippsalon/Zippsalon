import { View, Text, Modal, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../../components/AppText";
import { Button } from "../../components/Button";
import { REPORT_REASONS } from "../../api/feed";
import { colors } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

// The "⋯" sheet on a post. Picking a reason reports the post and hides it.
// `post` is the post the menu is open for, or null when closed.
export function PostMenu({ post, onClose, onReport }) {
  const insets = useSafeAreaInsets();

  function pickReason(reason) {
    onClose();
    onReport(post, reason);
  }

  return (
    <Modal visible={Boolean(post)} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.dismissArea} onPress={onClose} accessibilityLabel="Close menu" />

        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <AppText variant="h3">Report this post</AppText>
          <Text style={styles.subtitle}>Why are you reporting it? We'll hide it from your feed.</Text>

          {REPORT_REASONS.map((reason) => (
            <Pressable
              key={reason.value}
              onPress={() => pickReason(reason.value)}
              style={styles.reason}
              accessibilityRole="button"
            >
              <Text style={styles.reasonText}>{reason.label}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
          ))}

          <Button title="Cancel" variant="ghost" block onPress={onClose} style={styles.cancel} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "flex-end",
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    backgroundColor: colors.bg,
    padding: 20,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  subtitle: {
    ...fonts.body,
    fontSize: 12.5,
    color: colors.muted,
    marginTop: 4,
    marginBottom: 8,
  },
  reason: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  reasonText: {
    ...fonts.bodyBold,
    fontSize: 14,
    color: colors.ink,
  },
  cancel: {
    marginTop: 16,
  },
});
