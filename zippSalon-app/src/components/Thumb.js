import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";

const GRADS = [
  ["#7A2233", "#E4667B"],
  ["#5B2A56", "#B07AAA"],
  ["#1E4432", "#5B9779"],
  ["#5B3A16", "#C99657"],
  ["#3C1A39", "#5B2A56"],
  ["#B23A50", "#D79A3B"],
];

export function Thumb({ uri, seed = 0, style }) {
  if (uri) return <Image source={{ uri }} style={style} contentFit="cover" transition={200} />;

  const num =
    typeof seed === "number" && !isNaN(seed)
      ? Math.abs(seed)
      : String(seed)
          .split("")
          .reduce((acc, c) => acc + c.charCodeAt(0), 0);

  return <LinearGradient colors={GRADS[num % GRADS.length]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={style} />;
}
