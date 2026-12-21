import { View, Text, Pressable, StyleSheet } from "react-native";
import { AppText } from "./AppText";
import { colors, hitSlop } from "../theme";
import { fonts } from "../theme/fonts";

export function SectionHead({
  title,
  subtitle,
  action,
  onAction,
  style,
}) {
  return (
    <View style={[styles.row, style]}>
      <View style={styles.titleColumn}>
        <AppText variant="h3" style={styles.title}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="small" style={styles.subtitle}>
            {subtitle}
          </AppText>
        ) : null}
      </View>

      {action ? (
        <Pressable
          onPress={onAction}
          hitSlop={hitSlop.md}
          style={({ pressed }) => [pressed && styles.actionPressed]}
        >
          <Text style={styles.actionText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 10,
  },
  titleColumn: {
    flex: 1,
    paddingRight: 12,
  },
  title: {
    fontSize: 19,
  },
  subtitle: {
    marginTop: 2,
    color: colors.muted,
  },
  actionText: {
    ...fonts.bodyBold,
    fontSize: 12.5,
    color: colors.primary,
  },
  actionPressed: {
    opacity: 0.7,
  },
});
