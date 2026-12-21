import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { paymentsApi } from "../api/payments";
import { errorMessage } from "../api/client";
import { isBalanceChanged } from "../api/errors";
import { money } from "../utils/format";
import { openCheckout } from "../utils/razorpayCheckout";
import { useAuth } from "./useAuth";
import { invalidateMoney } from "./invalidateMoney";

// How many times we retry the verify call if the network drops after paying.
const VERIFY_ATTEMPTS = 3;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Verify can fail only because of a bad connection. The money is already taken,
// so we try a few times before giving up. (The server webhook is the backup.)
async function verifyWithRetry(bookingId, proof) {
  let lastError;
  for (let attempt = 1; attempt <= VERIFY_ATTEMPTS; attempt++) {
    try {
      return await paymentsApi.verify(bookingId, proof);
    } catch (e) {
      // 4xx means the server answered and said no. Retrying will not help.
      if (e?.response && e.response.status < 500) throw e;
      lastError = e;
      await wait(1500 * attempt);
    }
  }
  throw lastError;
}

// A short line telling the user how much of the wallet was used.
// The server applies wallet rules (minimum order, limits), so it can be less than expected or zero.
function describeWalletUse(started) {
  if (started.walletDeducted > 0) return `${money(started.walletDeducted)} paid from ZippCash`;
  return "ZippCash could not be used for this booking";
}

// Pays for a booking. Usage:
//   const { pay, paying } = usePayBooking();
//   const result = await pay({ bookingId, salonName, useWallet });
//
// result.status is one of:
//   "PAID"      - fully paid
//   "CANCELLED" - user closed the payment sheet
//   "FAILED"    - something went wrong, result.message says what
//   "PENDING"   - money was taken but we could not confirm yet (server webhook will finish it)
//
// result.walletMessage says how much wallet money was used, when the customer chose to use it.
export function usePayBooking() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [paying, setPaying] = useState(false);
  // A ref blocks a quick double tap. State would still be old on the second tap.
  const locked = useRef(false);

  const refreshData = (bookingId) => {
    queryClient.invalidateQueries({ queryKey: ["bookings"] });
    queryClient.invalidateQueries({ queryKey: ["booking", bookingId] });
    invalidateMoney(queryClient);
  };

  const pay = async ({ bookingId, salonName, useWallet = false }) => {
    if (locked.current) return { status: "FAILED", message: "A payment is already in progress" };
    locked.current = true;
    setPaying(true);

    // Set once the server has started the payment. Added to every result after that,
    // because the wallet is already charged even if the customer closes the Razorpay sheet.
    let walletMessage;
    const done = (result) => ({ ...result, walletMessage });

    try {
      // 1. Server creates the order and (optionally) uses wallet money first.
      const started = await paymentsApi.start(bookingId, { useWallet });
      if (useWallet) walletMessage = describeWalletUse(started);

      // Wallet covered everything, so there is nothing to open.
      if (started.remainingAmount <= 0 || !started.checkout) {
        refreshData(bookingId);
        return done({ status: "PAID" });
      }

      // 2. Customer pays in the Razorpay sheet.
      const proof = await openCheckout({
        checkout: started.checkout,
        salonName,
        prefill: {
          name: user?.name,
          email: user?.email,
          contact: user?.phone,
        },
      });

      // 3. Server checks the signature and marks the booking paid.
      try {
        await verifyWithRetry(bookingId, proof);
      } catch (e) {
        refreshData(bookingId);
        // Paid at Razorpay, but we could not confirm. Do not show "failed".
        if (!e?.response || e.response.status >= 500) return done({ status: "PENDING" });
        return done({ status: "FAILED", message: errorMessage(e) });
      }

      refreshData(bookingId);
      return done({ status: "PAID" });
    } catch (e) {
      // The wallet may have been charged before this failed, so always reload the numbers.
      refreshData(bookingId);
      if (e?.cancelled) return done({ status: "CANCELLED" });
      if (isBalanceChanged(e)) {
        return done({ status: "FAILED", message: "Your wallet balance changed. Please review and try again." });
      }
      // No answer from the server: we do not know if the payment started.
      if (!e?.response) {
        return done({ status: "FAILED", message: "Connection problem. Check your booking before paying again." });
      }
      return done({ status: "FAILED", message: errorMessage(e) });
    } finally {
      locked.current = false;
      setPaying(false);
    }
  };

  return { pay, paying };
}
