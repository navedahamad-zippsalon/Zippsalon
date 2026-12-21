import { createContext, useContext, useRef, useState, useCallback } from "react";
import { Animated, Text, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, radius } from "../theme";
import { Icon } from "./Icon";
import { fonts } from "../theme/fonts";

const ToastContext = createContext((_msg, _type) => {});
export const useToast = () => useContext(ToastContext);

const toastStyles = {
  info: { bg: colors.ink, text: "#FFFFFF", icon: null },
  success: { bg: "#256B45", text: "#FFFFFF", icon: "check" },
  error: { bg: "#B5384F", text: "#FFFFFF", icon: "close" },
};

export function ToastProvider({ children }) {
  const [msg, setMsg] = useState("");
  const [type, setType] = useState("info");
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const animRef = useRef(null);
  const insets = useSafeAreaInsets();

  const show = useCallback(
    (message, toastType = "info") => {
      if (animRef.current) {
        animRef.current.stop();
      }
      setMsg(message);
      setType(toastType);

      animRef.current = Animated.sequence([
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.delay(2000),
        Animated.timing(opacityAnim, {
          toValue: 0,
          duration: 250,
          useNativeDriver: true,
        }),
      ]);

      animRef.current.start();
    },
    [opacityAnim]
  );

  const currentTheme = toastStyles[type] || toastStyles.info;
  const bottomOffset = Math.max(80, insets.bottom + 60);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.toast,
          {
            bottom: bottomOffset,
            backgroundColor: currentTheme.bg,
            opacity: opacityAnim,
          },
        ]}
      >
        {currentTheme.icon ? (
          <Icon name={currentTheme.icon} size={16} color={currentTheme.text} weight="bold" />
        ) : null}
        <Text style={[styles.text, { color: currentTheme.text }]}>{msg}</Text>
      </Animated.View>
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
    zIndex: 9999,
  },
  text: {
    ...fonts.bodyBold,
    fontSize: 12.5,
  },
});
