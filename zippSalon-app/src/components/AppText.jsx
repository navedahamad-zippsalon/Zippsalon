import { Text, StyleSheet } from "react-native";
import { colors } from "../theme/colors";
import { fonts } from "../theme/fonts";

export function AppText({
  variant = "body",
  color,
  align,
  style,
  children,
  ...rest
}) {
  const resolvedColor = color ? (colors[color] || color) : undefined;
  const textAlignStyle = align ? { textAlign: align } : undefined;
  const variantStyle = styles[variant] || styles.body;

  return (
    <Text
      {...rest}
      style={[
        variantStyle,
        resolvedColor && { color: resolvedColor },
        textAlignStyle,
        style,
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  h1: { ...fonts.heading, fontSize: 26, color: colors.ink },
  h2: { ...fonts.heading, fontSize: 21, color: colors.ink },
  h3: { ...fonts.heading, fontSize: 17, color: colors.ink },
  body: {
    ...fonts.body,
    fontSize: 14,
    color: colors.ink,
    lineHeight: 20,
  },
  bodyBold: { ...fonts.heavy, fontSize: 14, color: colors.ink },
  small: { ...fonts.body, fontSize: 12, color: colors.muted },
  eyebrow: {
    ...fonts.mono,
    fontSize: 10.5,
    letterSpacing: 1.3,
    textTransform: "uppercase",
    color: colors.primary,
  },
  mono: { ...fonts.monoBold, fontSize: 13, color: colors.ink },
});
