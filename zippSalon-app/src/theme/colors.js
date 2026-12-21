export const colors = {
  // Brand & Accent
  bgShell: "#241220",
  primary: "#5B2A56",
  primaryDark: "#3C1A39",
  primaryTint: "#F1E6EF",

  // Warm Accents
  gold: "#D79A3B",
  goldTint: "#FBEFDA",
  rose: "#E4667B",
  roseTint: "#FCEAEE",
  success: "#3F9169",
  successTint: "#E7F4ED",

  // Neutral & Surfaces
  bg: "#FBF6F1",
  surface: "#FFFFFF",
  surface2: "#F6EDE9",
  card: "#FFFFFF",
  white: "#FFFFFF",
  black: "#000000",
  transparent: "transparent",

  // Typography & Borders
  ink: "#241220",
  inkSoft: "#4A3A47",
  muted: "#8C7C8A",
  line: "#ECE1E5",
  border: "#ECE1E5",

  // Feedback & Star Rating
  star: "#E59819",
  error: "#E4667B",
  errorTint: "#FCEAEE",

  liveDot: "#2ECC71",
  successText: "#1E6B42",
  whiteSoft: "rgba(255, 255, 255, 0.22)",
  onDark: "rgba(255, 255, 255, 0.85)",
  overlay: "rgba(36, 18, 32, 0.65)",

  // Luxury touches: thin gold lines and frosted dark panels
  goldLine: "rgba(215, 154, 59, 0.38)",
  goldGlow: "rgba(215, 154, 59, 0.16)",
  glass: "rgba(255, 255, 255, 0.07)",
  glassBorder: "rgba(215, 154, 59, 0.30)",
};

export const radius = {
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
};

export const spacing = {
  "2xs": 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  "2xl": 24,
  xxxl: 28,
  "4xl": 36,
};

export const hitSlop = {
  sm: { top: 6, bottom: 6, left: 6, right: 6 },
  md: { top: 10, bottom: 10, left: 10, right: 10 },
  lg: { top: 16, bottom: 16, left: 16, right: 16 },
};

export const shadow = {
  card: {
    shadowColor: "#241220",
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  // Soft golden glow for stars, totals and highlighted cards
  glow: {
    shadowColor: "#D79A3B",
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  pop: {
    shadowColor: "#241220",
    shadowOpacity: 0.18,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
};

export const gradients = {
  ai: [colors.primary, colors.rose],
  primary: [colors.primary, colors.primaryDark],
  gold: [colors.gold, "#B87C24"],
  brand: [colors.primary, colors.rose],
  // Deep plum fading to near-black, used for hero headers and the review sheet
  luxe: [colors.primaryDark, colors.bgShell],
};
