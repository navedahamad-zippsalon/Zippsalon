import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import RequestFeedback from "../../../components/RequestFeedback";
import { staffDateKey } from "../../../utils/staffSchedule";
import { StaffScheduleProvider, useStaffSchedule } from "./context/StaffScheduleContext";
import ScheduleHeader from "./components/ScheduleHeader";
import ScheduleDateStrip from "./components/ScheduleDateStrip";
import ScheduleSummaryCard from "./components/ScheduleSummaryCard";
import ScheduleFilters from "./components/ScheduleFilters";
import ScheduleTimeline from "./components/ScheduleTimeline";
import ScheduleDetailsModal from "./components/ScheduleDetailsModal";
import { scheduleColors as colors } from "./scheduleTheme";

export default function StaffScheduleScreen({ route }) {
  return <StaffScheduleProvider><StaffScheduleContent route={route} /></StaffScheduleProvider>;
}

function StaffScheduleContent({ route }) {
  const state = useStaffSchedule();
  const { selectedDate, loadSchedule, selectDate } = state;
  const [selectedSlotId, setSelectedSlotId] = useState(null);
  const [now, setNow] = useState(new Date());
  // Only show the pull-to-refresh spinner for a real pull, not for background reloads
  // after blocking/opening a slot (that spinner made the page jump to the top).
  const [pulling, setPulling] = useState(false);
  const pullToRefresh = useCallback(async () => {
    setPulling(true);
    try { await state.refreshSchedule(); } finally { setPulling(false); }
  }, [state.refreshSchedule]);
  const schedule = state.schedule?.date === selectedDate ? state.schedule : null;
  const selectedSlot = schedule?.slots.find((slot) => slot.slotId === selectedSlotId);
  const today = staffDateKey(now, schedule?.timezone);

  useEffect(() => {
    if (route?.params?.date) selectDate(route.params.date);
  }, [route?.params?.date, route?.params?.requestId, selectDate]);

  useEffect(() => { setSelectedSlotId(null); }, [selectedDate]);

  useFocusEffect(useCallback(() => {
    loadSchedule(selectedDate);
    setNow(new Date());
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") {
        setNow(new Date());
        loadSchedule(selectedDate);
      }
    });
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => { subscription.remove(); clearInterval(timer); };
  }, [selectedDate, loadSchedule]));

  const disabled = Boolean(state.loading || state.busyId || state.error);

  // Remember where the user has scrolled to, and put them back there after the
  // schedule reloads (block/open slot, start/complete service). While a reload is
  // running the content can briefly shrink, which makes React Native jump to the top.
  const scrollRef = useRef(null);
  const offsetRef = useRef(0);
  const reloading = Boolean(state.loading || state.busyId);
  const reloadingRef = useRef(reloading);
  reloadingRef.current = reloading;
  const restoreScroll = useCallback(() => {
    if (offsetRef.current > 0) scrollRef.current?.scrollTo({ y: offsetRef.current, animated: false });
  }, []);
  useEffect(() => {
    if (!reloading) requestAnimationFrame(restoreScroll);
  }, [reloading, restoreScroll]);
  useEffect(() => { offsetRef.current = 0; scrollRef.current?.scrollTo({ y: 0, animated: false }); }, [selectedDate]);

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
      <ScrollView ref={scrollRef} scrollEventThrottle={16}
        onScroll={(event) => { if (!reloadingRef.current) offsetRef.current = event.nativeEvent.contentOffset.y; }}
        onContentSizeChange={() => { if (reloadingRef.current) restoreScroll(); }}
        contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={pulling} onRefresh={pullToRefresh} tintColor={colors.primary} />}>
        <ScheduleHeader schedule={schedule} />
        <ScheduleDateStrip selectedDate={selectedDate} today={today} onSelect={selectDate} disabled={Boolean(state.busyId)} />
        {state.error && <RequestFeedback title="Schedule unavailable" message={state.error} onRetry={state.refreshSchedule} disabled={state.loading || Boolean(state.busyId)} />}
        {state.actionMessage && <RequestFeedback title="Schedule update" message={state.actionMessage} onRetry={state.refreshSchedule} disabled={state.loading || Boolean(state.busyId)} />}
        {!schedule && state.loading && <View style={styles.loading}><ActivityIndicator color={colors.primary} size="large" /><Text style={styles.description}>Loading your schedule…</Text></View>}
        {schedule && <>
          <ScheduleSummaryCard summary={schedule.summary} />
          <Text style={styles.note}>Switch off an open slot to block new bookings for that time. Reopen it whenever you are ready.</Text>
          <ScheduleFilters filter={state.filter} onChange={state.setFilter} />
          <ScheduleTimeline schedule={schedule} filter={state.filter} now={now} disabled={disabled} busyId={state.busyId} onOpen={setSelectedSlotId} onToggle={state.toggleSlot} />
          <Text style={styles.description}>Commission reflects recorded transactions, not an estimate for upcoming services.</Text>
        </>}
      </ScrollView>
      <ScheduleDetailsModal
        key={selectedSlotId || "closed"} slot={selectedSlot} schedule={schedule}
        busy={Boolean(state.busyId)} disabled={disabled} message={state.actionMessage}
        onClose={() => setSelectedSlotId(null)}
        onStart={() => selectedSlot && state.startService(selectedSlot.slotId)}
        onComplete={(notes) => selectedSlot && state.completeService(selectedSlot.slotId, notes)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background }, content: { padding: 20, paddingBottom: 32 },
  loading: { paddingVertical: 60, alignItems: "center", gap: 16 }, note: { fontSize: 12, lineHeight: 20, color: colors.muted, marginBottom: 18 },
  description: { fontSize: 11, lineHeight: 19, color: colors.muted, marginTop: 18, textAlign: "center" },
});
