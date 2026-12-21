import { useMemo, useState } from "react";
import { View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { Screen } from "../../components/Screen";
import { AppText } from "../../components/AppText";
import { TabRow } from "../../components/TabRow";
import { Skeleton, EmptyState, ErrorState } from "../../components/States";
import { bookingsApi } from "../../api/bookings";
import { normalizeBooking } from "../../utils/bookingNormalizer";
import { BookingCard } from "./BookingCard";

const TAB_ITEMS = [
  { key: "upcoming", label: "Upcoming" },
  { key: "past", label: "Past" },
  { key: "cancelled", label: "Cancelled" },
];

export function BookingsScreen() {
  const nav = useNavigation();
  const [tab, setTab] = useState("upcoming");

  const {
    data: rawBookings = [],
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["bookings"],
    queryFn: () => bookingsApi.myBookings(),
  });

  const grouped = useMemo(() => {
    const now = new Date();
    const buckets = { upcoming: [], past: [], cancelled: [] };

    for (const raw of rawBookings) {
      const b = normalizeBooking(raw);
      if (!b) continue;
      const bookingTime = b.bookingDate ? new Date(b.bookingDate) : null;
      const isPastDate =
        bookingTime && !Number.isNaN(bookingTime.getTime()) ? bookingTime < now : false;

      if (b.status === "cancelled") {
        buckets.cancelled.push(b);
      } else if (b.status === "completed" || isPastDate) {
        buckets.past.push(b);
      } else {
        buckets.upcoming.push(b);
      }
    }

    const byTime = (item) => (item.bookingDate ? new Date(item.bookingDate).getTime() : 0);
    buckets.upcoming.sort((a, b) => byTime(a) - byTime(b));
    buckets.past.sort((a, b) => byTime(b) - byTime(a));
    buckets.cancelled.sort((a, b) => byTime(b) - byTime(a));

    return buckets;
  }, [rawBookings]);

  const list = grouped[tab] || [];

  return (
    <Screen refreshing={isRefetching} onRefresh={refetch}>
      <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>
        <AppText variant="h2">My Bookings</AppText>
      </View>

      <TabRow value={tab} onChange={setTab} items={TAB_ITEMS} />

      <View style={{ paddingTop: 16 }}>
        {isLoading ? (
          <View style={{ paddingHorizontal: 20, gap: 14 }}>
            <Skeleton style={{ height: 120, borderRadius: 16 }} />
            <Skeleton style={{ height: 120, borderRadius: 16 }} />
          </View>
        ) : isError ? (
          <ErrorState title="Failed to load bookings" onRetry={refetch} />
        ) : list.length === 0 ? (
          <EmptyState
            icon="calendar"
            title={`No ${tab} bookings`}
            message="When you book a service it'll show up here."
            actionLabel={tab === "upcoming" ? "Explore Salons" : undefined}
            onAction={tab === "upcoming" ? () => nav.navigate("Search") : undefined}
          />
        ) : (
          list.map((b) => (
            <BookingCard
              key={b.id}
              b={b}
              onPress={() => nav.navigate("BookingDetail", { bookingId: b.id, booking: b })}
            />
          ))
        )}
      </View>
    </Screen>
  );
}
