import { View, Text, Pressable, Switch, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius } from "../theme/colors";
import { fonts } from "../theme/fonts";
import { money } from "../utils/format";

const METHODS = [
  { key: "ONLINE", title: "Pay online", note: "UPI, cards, netbanking", icon: "card-outline" },
  { key: "AT_SALON", title: "Pay at salon", note: "Pay after your service", icon: "storefront-outline" },
];

// Lets the customer choose how to pay, and optionally use ZippCash first.
export function PaymentMethodPicker({ method, onChangeMethod, walletBalance, useWallet, onToggleWallet }) {
  const showWallet = method === "ONLINE" && walletBalance > 0;

  return (
    <View>
      {METHODS.map((item) => {
        const selected = method === item.key;
        return (
          <Pressable
            key={item.key}
            onPress={() => onChangeMethod(item.key)}
            style={[styles.option, selected && styles.optionOn]}
          >
            <Ionicons name={item.icon} size={22} color={selected ? colors.primary : colors.muted} />
            <View style={styles.optionText}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.note}>{item.note}</Text>
            </View>
            <Ionicons
              name={selected ? "radio-button-on" : "radio-button-off"}
              size={20}
              color={selected ? colors.primary : colors.line}
            />
          </Pressable>
        );
      })}

      {showWallet ? (
        <View style={styles.walletRow}>
          <View style={styles.optionText}>
            <Text style={styles.title}>Use ZippCash</Text>
            <Text style={styles.note}>
              {useWallet
                ? `Balance ${money(walletBalance)} · part of the booking can be paid with it. Wallet rules apply.`
                : `Balance ${money(walletBalance)}`}
            </Text>
          </View>
          <Switch
            value={useWallet}
            onValueChange={onToggleWallet}
            accessibilityLabel="Use ZippCash for this booking"
            trackColor={{ true: colors.primary }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    marginBottom: 10,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  optionOn: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryTint,
  },
  optionText: {
    flex: 1,
  },
  title: {
    ...fonts.bodyBold,
    fontSize: 14,
    color: colors.ink,
  },
  note: {
    ...fonts.body,
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  walletRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
    paddingTop: 4,
  },
});
