import { createNavigationContainerRef } from "@react-navigation/native";
import * as Linking from "expo-linking";

export const navRef = createNavigationContainerRef();

let pendingData = null;

/**
 * Navigates to the screen matching a notification's payload.
 * Queues the payload if the navigator is not ready yet (e.g. cold start).
 */
export function routeFromPush(data) {
  if (!data) return;

  if (!navRef.isReady()) {
    pendingData = data;
    return;
  }

  switch (data?.type) {
    case "booking":
      if (data?.id) {
        navRef.navigate("BookingDetail", { bookingId: String(data.id) });
      } else {
        navRef.navigate("Notifications");
      }
      break;
    case "offers":
    case "offer":
    case "promo":
      navRef.navigate("Offers");
      break;
    case "wallet":
      navRef.navigate("Wallet");
      break;
    case "salon":
      if (data?.id) {
        navRef.navigate("Salon", { id: String(data.id) });
      } else {
        navRef.navigate("Notifications");
      }
      break;
    default:
      navRef.navigate("Notifications");
      break;
  }
}

export function flushPendingPushRoute() {
  if (!pendingData || !navRef.isReady()) return;
  const next = pendingData;
  pendingData = null;
  routeFromPush(next);
}

// ---- Referral deep link: zippsalon://referral?code=ABCD2345 ----

let pendingReferralCode = null;

// A referral code is exactly 8 letters or digits. A link is outside input, so never trust it.
export const REFERRAL_CODE_LENGTH = 8;

export function cleanReferralCode(raw) {
  return String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, REFERRAL_CODE_LENGTH);
}

// Remembers the code from a referral link. Other links are ignored.
export function saveReferralLink(url) {
  if (!url) return;
  const { hostname, path, queryParams } = Linking.parse(url);
  const isReferralLink = hostname === "referral" || String(path || "").includes("referral");
  if (!isReferralLink) return;
  pendingReferralCode = cleanReferralCode(queryParams?.code);
}

// Opens the referral screen with the code filled in. Call only when the user is logged in.
export function openPendingReferral() {
  if (pendingReferralCode === null || !navRef.isReady()) return;
  const code = pendingReferralCode;
  pendingReferralCode = null;
  navRef.navigate("Referral", { code });
}
