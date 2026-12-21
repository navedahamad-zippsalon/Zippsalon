import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { colors } from "../theme/colors";
import { ICONS } from "../theme/icons";

// One place to draw every icon in the app. Screens only use the semantic name,
// for example <Icon name="crown" />, and this file picks the right icon set.
export function Icon({ name, size = 20, color = colors.ink, weight = "duotone", style }) {
  const entry = ICONS[name];
  const set = entry?.set || "ion";

  if (set === "ph") {
    const PhosphorIcon = entry.icon;
    return <PhosphorIcon size={size} color={color} weight={weight} style={style} />;
  }

  const iconName = entry?.name || name;

  if (set === "mci") {
    return <MaterialCommunityIcons name={iconName} size={size} color={color} style={style} />;
  }

  return <Ionicons name={iconName} size={size} color={color} style={style} />;
}
