// Small wrapper around the Razorpay native SDK.
//
// The SDK is native code, so it does not exist in Expo Go or on web.
// We load it lazily so the rest of the app still runs there.

function loadSdk() {
  try {
    return require("react-native-razorpay").default;
  } catch {
    return null;
  }
}

export function isCheckoutAvailable() {
  return loadSdk() !== null;
}

// Opens the Razorpay payment sheet.
// Resolves with { razorpayOrderId, razorpayPaymentId, razorpaySignature }.
// Rejects with an Error. error.cancelled is true when the user closed the sheet.
export async function openCheckout({ checkout, salonName, prefill }) {
  const sdk = loadSdk();
  if (!sdk) {
    throw new Error("Online payment needs the ZippSalon app build. It does not work in Expo Go.");
  }

  const options = {
    key: checkout.keyId,
    order_id: checkout.orderId,
    amount: checkout.amount, // in paise, exactly as the server created the order
    currency: checkout.currency || "INR",
    name: "ZippSalon",
    description: salonName || "Salon booking",
    prefill,
    theme: { color: "#5B2A56" },
  };

  try {
    const result = await sdk.open(options);
    return {
      razorpayOrderId: result.razorpay_order_id,
      razorpayPaymentId: result.razorpay_payment_id,
      razorpaySignature: result.razorpay_signature,
    };
  } catch (e) {
    const text = String(e?.description || e?.message || "");
    const error = new Error(text || "Payment was not completed");
    error.cancelled = /cancel/i.test(text);
    throw error;
  }
}
