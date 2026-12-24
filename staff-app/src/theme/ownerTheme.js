// All the colours used on the Owner side, in one place.
// If we want to change a colour later, we only change it here.
export const ownerColors = {
  background: "#F3F3F7", // light grey page background
  surface: "#FFFFFF", // white cards
  ink: "#12121C", // almost-black text and dark cards
  muted: "#7A7A8C", // grey secondary text
  line: "#E7E7EF", // thin divider lines

  primary: "#5B3DF5", // purple brand colour
  primarySoft: "#EEEAFE",
  lime: "#D4FF4F", // bright highlight colour

  success: "#13A05A",
  successSoft: "#E2F6EA",
  danger: "#E5484D",
  dangerSoft: "#FDECEC",
  warn: "#B7790B",
  warnSoft: "#FDF4E1",
  info: "#2F7BF5",
  infoSoft: "#E6EFFE",

  heroMuted: "#A9A9BC", // grey text on dark cards
};

// The bottom tab bar floats over the screen.
// Every Owner screen adds this much empty space at the bottom
// so the last card is not hidden behind the tab bar.
export const TAB_BAR_SPACE = 120;
