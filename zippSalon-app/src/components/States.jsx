import { View, Animated, StyleSheet } from "react-native";
import { useEffect, useRef } from "react";
import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { Button } from "./Button";
import { colors, radius } from "../theme";

export function EmptyState({
  icon = "sparkle",
  title,
  message,
  actionLabel,
  onAction,
  style,
}) {
  return (
    <View style={[styles.center, style]}>
      <View style={styles.circle}>
        {typeof icon === "string" ? (
          <Icon name={icon} size={32} color={colors.primary} />
        ) : (
          icon
        )}
      </View>
      <AppText variant="h3" style={styles.title}>
        {title}
      </AppText>
      {message ? (
        <AppText variant="small" style={styles.message}>
          {message}
        </AppText>
      ) : null}
      {actionLabel && onAction ? (
        <Button title={actionLabel} onPress={onAction} size="sm" />
      ) : null}
    </View>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message = "Check your internet connection and try again.",
  actionLabel = "Try Again",
  onRetry,
  style,
}) {
  return (
    <EmptyState
      icon="warning"
      title={title}
      message={message}
      actionLabel={actionLabel}
      onAction={onRetry}
      style={style}
    />
  );
}

// Grey pulsing box shown while data loads.
export function Skeleton({ width, height, borderRadius = radius.sm, style }) {
  const opacityAnim = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacityAnim, {
          toValue: 0.9,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 0.35,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();

    return () => loop.stop();
  }, [opacityAnim]);

  return (
    <Animated.View
      style={[
        styles.skeleton,
        width !== undefined && { width },
        height !== undefined && { height },
        borderRadius !== undefined && { borderRadius },
        { opacity: opacityAnim },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  center: {
    padding: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  circle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primaryTint,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  title: {
    marginBottom: 6,
    textAlign: "center",
  },
  message: {
    textAlign: "center",
    marginBottom: 16,
    lineHeight: 18,
    maxWidth: 280,
  },
  skeleton: {
    backgroundColor: colors.line,
  },
});
