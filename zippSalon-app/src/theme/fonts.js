// App uses the device's default font (San Francisco on iOS, Roboto on Android).
// Each entry is a style, so it is used like:  { ...fonts.bodyBold }
// To switch to a custom font later, add a fontFamily here, e.g.
//   bodyBold: { fontFamily: "Manrope_700Bold" }
import { Platform } from "react-native";

// Elegant serif for luxury headings and totals (built into iOS and Android).
const serifFamily = Platform.select({ ios: "Georgia", default: "serif" });

export const fonts = {
  serif: { fontFamily: serifFamily, fontWeight: "600" },
  heading: { fontWeight: "600" },
  headingBold: { fontWeight: "700" },
  body: { fontWeight: "400" },
  bodyBold: { fontWeight: "700" },
  heavy: { fontWeight: "800" },
  mono: { fontWeight: "500" },
  monoBold: { fontWeight: "600" },
};
