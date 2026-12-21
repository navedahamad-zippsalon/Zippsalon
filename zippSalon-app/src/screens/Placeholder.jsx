import { View } from "react-native";
import { AppText } from "../components/AppText";
import { colors } from "../theme/colors";

export function PlaceholderScreen({ route }) {
  const name = route?.name || "Screen";

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.bg,
      }}
    >
      <AppText variant="h2">{name}</AppText>
    </View>
  );
}
