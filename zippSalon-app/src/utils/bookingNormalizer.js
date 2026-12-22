import { formatDate, formatTime } from "./format";

const STATUS_MAP = {
  CONFIRMED: "confirmed",
  CHECKED_IN: "confirmed",
  PENDING: "pending",
  DONE: "completed",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
  NO_SHOW: "cancelled",
};

/**
 * Formats a salon address object or string into a readable single-line address.
 */
function formatSalonAddress(address, fallbackName) {
  if (!address) return fallbackName || "";
  if (typeof address === "string") return address;

  const parts = [address.line1, address.line2, address.city, address.state]
    .map((p) => (p ? String(p).trim() : ""))
    .filter(Boolean);

  return parts.length > 0 ? parts.join(", ") : fallbackName || "";
}

/**
 * Formats a booking's date/time into a friendly label like "Tomorrow, 2:00 PM".
 */
function formatDateLabel(bookingDate) {
  if (!bookingDate) return "Upcoming";
  const datePart = formatDate(bookingDate);
  const timePart = formatTime(bookingDate);
  if (datePart && timePart) return `${datePart}, ${timePart}`;
  return datePart || timePart || "Upcoming";
}

/**
 * Normalizes both list (`bookingView`) and detail (`bookingDetails`) backend payloads
 * into a flat, UI-ready booking object.
 */
export function normalizeBooking(b) {
  if (!b) return null;

  const rawStatus = String(b.bookingStatus || b.status || "CONFIRMED").toUpperCase();
  const status = STATUS_MAP[rawStatus] || "confirmed";

  const salonObj = typeof b.salon === "object" && b.salon !== null ? b.salon : null;
  const salonName = salonObj ? salonObj.name || "Zipp Salon" : b.salon || "Zipp Salon";
  const salonId = b.salonId || salonObj?.id || null;

  const rawPhone = salonObj?.phone || null;
  const countryCode = salonObj?.countryCode || "";
  const salonPhone =
    b.salonPhone ||
    (rawPhone ? (rawPhone.startsWith("+") ? rawPhone : `${countryCode}${rawPhone}`) : null);

  const servicesText = Array.isArray(b.services)
    ? b.services.map((s) => s.name).filter(Boolean).join(" + ") || "Salon Service"
    : b.services || "Salon Service";

  const stylistName =
    typeof b.staff === "object" && b.staff !== null
      ? b.staff.name || "Any Available"
      : b.stylist || "Any Available";

  // Name of the person who made the booking (registered customer or guest)
  const customer = typeof b.customer === "object" && b.customer !== null ? b.customer : null;
  const customerName =
    customer?.name ||
    customer?.fullName ||
    [customer?.firstName, customer?.lastName].filter(Boolean).join(" ") ||
    b.customerName ||
    null;

  const price = Number(b.finalAmount ?? b.total ?? b.price ?? 0);
  // Bill breakdown. GST fields are 0 until the server sends them.
  const amount = (value) => Number(value) || 0;
  const subtotal = amount(b.subtotal ?? b.totalAmount) || price;
  const discount = amount(b.discountAmount ?? b.discount);
  let cgst = amount(b.cgstAmount ?? b.cgst);
  let sgst = amount(b.sgstAmount ?? b.sgst);
  const igst = amount(b.igstAmount ?? b.igst);
  const gst = amount(b.gstAmount ?? b.totalTaxAmount ?? b.tax) || cgst + sgst + igst;
  // The server may send only the total tax. A salon sells in its own state, so that tax
  // is CGST and SGST in equal halves. SGST takes the remainder so the two always add up.
  if (gst > 0 && cgst === 0 && sgst === 0 && igst === 0) {
    cgst = Math.round((gst / 2) * 100) / 100;
    sgst = Math.round((gst - cgst) * 100) / 100;
  }
  const paid = b.paid !== undefined ? Boolean(b.paid) : b.paymentStatus === "COMPLETED";
  const rating = b.rating ?? b.review?.rating ?? b.reviews?.[0]?.rating ?? null;

  return {
    id: b.id,
    code: b.code || b.bookingNumber || String(b.id || "").slice(-8).toUpperCase(),
    dateLabel: b.dateLabel || formatDateLabel(b.bookingDate),
    bookingDate: b.bookingDate || null,
    services: servicesText,
    salon: salonName,
    salonId,
    salonPhone,
    salonAddress: b.salonAddress || formatSalonAddress(salonObj?.address, salonName),
    salonLocation: b.salonLocation || salonObj?.location || null,
    customerName,
    stylist: stylistName,
    price,
    subtotal,
    discount,
    cgst,
    sgst,
    igst,
    gst,
    paid,
    status,
    rating: rating !== null && rating !== undefined ? Number(rating) : null,
  };
}
