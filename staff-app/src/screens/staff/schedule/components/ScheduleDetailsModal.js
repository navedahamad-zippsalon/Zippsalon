import { useState } from "react";
import { Alert, Modal, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AppButton from "../../../../components/AppButton";
import StatusBadge from "../../../../components/StatusBadge";
import { canStartStaffBooking, staffDateKey } from "../../../../utils/staffSchedule";
import { formatMoney } from "../../../../utils/staffFormat";
import { scheduleColors as colors } from "../scheduleTheme";

export default function ScheduleDetailsModal({ slot, schedule, busy, disabled, message, onClose, onStart, onComplete }) {
  const [notes, setNotes] = useState("");
  const canStart = slot && schedule && canStartStaffBooking(slot, schedule.availability, schedule.date, schedule.timezone)
    && !schedule.slots.some((item) => item.status === "IN_PROGRESS");
  function confirmComplete() {
    Alert.alert("Complete service?", "This will mark this appointment as completed.", [
      { text: "Cancel", style: "cancel" },
      { text: "Complete", onPress: () => onComplete(notes.trim() || undefined) },
    ]);
  }
  return (
    <Modal visible={Boolean(slot)} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.eyebrow}>APPOINTMENT DETAILS</Text>
          <Text style={styles.name}>{slot?.customer}</Text>
          {slot && <StatusBadge label={slot.label} tone={slot.tone} />}
          <Text style={styles.service}>{slot?.service}</Text>
          <View style={styles.card}>
            <Detail label="Date" value={schedule?.date} />
            <Detail label="Time" value={slot ? `${slot.time} – ${slot.endTime}` : "—"} />
            <Detail label="Duration" value={slot ? `${slot.duration ?? "—"} min` : "—"} />
            <Detail label="Booking value" value={formatMoney(slot?.amount)} />
            <Detail label="Recorded commission" value={formatMoney(slot?.commission)} />
            <Detail label="Payment status" value={slot?.paymentStatus?.replaceAll("_", " ")} />
            {slot?.customerPhone && <Detail label="Customer phone" value={slot.customerPhone} />}
          </View>
          {message && <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text>}
          {slot?.backendStatus === "CONFIRMED" && <>
            <AppButton label="Start service" disabled={disabled || !canStart} loading={busy} onPress={onStart} />
            {!canStart && <Text style={styles.hint}>{schedule?.date !== staffDateKey(new Date(), schedule?.timezone) ? "Services can only be started on their appointment date." : "Check in from Home and finish any current service before starting this appointment."}</Text>}
          </>}
          {["CHECKED_IN", "IN_PROGRESS"].includes(slot?.backendStatus) && <>
            <Text style={styles.label}>Completion notes · optional</Text>
            <TextInput accessibilityLabel="Service completion notes" multiline maxLength={1000} value={notes} onChangeText={setNotes} placeholder="Add any service notes" placeholderTextColor={colors.muted} style={styles.input} editable={!busy} />
            <AppButton label="Complete service" onPress={confirmComplete} disabled={disabled} loading={busy} />
          </>}
          {slot?.backendStatus === "PENDING" && <Text style={styles.hint}>This appointment is awaiting confirmation.</Text>}
        </ScrollView>
        <View style={styles.footer}><AppButton label="Back to schedule" onPress={onClose} secondary /></View>
      </SafeAreaView>
    </Modal>
  );
}

function Detail({ label, value }) {
  return <View style={styles.detail}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value || "—"}</Text></View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background }, content: { padding: 24, gap: 16 }, eyebrow: { fontSize: 10, letterSpacing: 1.5, fontWeight: "700", color: colors.muted },
  name: { fontSize: 28, fontWeight: "800", color: colors.text }, service: { fontSize: 16, color: colors.muted, lineHeight: 24 }, card: { padding: 20, borderRadius: 20, backgroundColor: colors.surface, gap: 17 },
  detail: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }, label: { fontSize: 12, color: colors.muted }, value: { fontSize: 13, fontWeight: "600", color: colors.text, flexShrink: 1 },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 16, minHeight: 100, color: colors.text, textAlignVertical: "top" },
  footer: { padding: 24 }, message: { color: colors.amber, fontSize: 13, lineHeight: 20 }, hint: { fontSize: 12, lineHeight: 20, color: colors.muted },
});
