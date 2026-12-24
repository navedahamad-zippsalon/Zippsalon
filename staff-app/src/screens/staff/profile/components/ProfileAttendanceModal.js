import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import AppButton from "../../../../components/AppButton";
import { formatTime } from "../../../../utils/staffFormat";
import { useStaffProfile } from "../context/StaffProfileContext";
import { profileDate } from "../utils/profileHelpers";
import { ProfileField, ProfileModal, ProfileRow, ProfileSectionState, profileStyles as styles } from "./ProfileUi";

export default function ProfileAttendanceModal({ onClose }) {
  const state = useStaffProfile();
  const [month, setMonth] = useState("");
  const [limit, setLimit] = useState(30);
  const valid = !month || /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const records = useMemo(() => (state.attendance || []).filter((record) => !month || record.date?.slice(0, 7) === month), [state.attendance, month]);
  return <ProfileModal title="Attendance history" onClose={onClose}>
    <ProfileSectionState loading={state.loading.attendance || (!state.attendance && !state.errors.attendance)} error={state.errors.attendance} onRetry={() => state.load("attendance")}>
      {state.attendance && <>
        <Text style={styles.muted}>Recorded attendance across your staff memberships. Dates without records are not marked as absent.</Text>
        <ProfileField label="Filter month (YYYY-MM)" value={month} placeholder="All recorded dates" maxLength={7} onChangeText={(value) => { setMonth(value); setLimit(30); }} />
        {!valid ? <Text style={styles.muted}>Enter a month such as 2026-12, or clear the filter.</Text> : <>
          {!records.length && <Text style={styles.text}>No attendance records for this selection.</Text>}
          {records.slice(0, limit).map((record) => <View key={record.id} style={styles.card}>
            <Text style={styles.heading}>{profileDate(record.date)}</Text>
            <ProfileRow label="Status" value={record.status?.replace(/_/g, " ")} />
            <ProfileRow label="Check-in" value={record.checkInTime && !Number.isNaN(new Date(record.checkInTime).getTime()) ? formatTime(new Date(record.checkInTime), "Asia/Kolkata") : null} />
            <ProfileRow label="Check-out" value={record.checkOutTime && !Number.isNaN(new Date(record.checkOutTime).getTime()) ? formatTime(new Date(record.checkOutTime), "Asia/Kolkata") : null} />
            <ProfileRow label="Recorded working minutes" value={record.totalWorkingMinutes} />
          </View>)}
          {records.length > limit && <AppButton label="Show more records" secondary onPress={() => setLimit((previous) => previous + 30)} />}
        </>}
        <AppButton label="Refresh attendance" secondary onPress={() => state.load("attendance")} />
      </>}
    </ProfileSectionState>
  </ProfileModal>;
}
