import { useState } from "react";
import { Alert, Text } from "react-native";
import AppButton from "../../../../components/AppButton";
import RequestFeedback from "../../../../components/RequestFeedback";
import { useStaffProfile } from "../context/StaffProfileContext";
import { dateInput, personalPayload } from "../utils/profileHelpers";
import { ProfileChoices, ProfileField, ProfileModal, profileStyles as styles } from "./ProfileUi";

export default function ProfileEditModal({ profile, onClose }) {
  const state = useStaffProfile();
  const initial = { firstName: profile.firstName || "", lastName: profile.lastName || "", gender: profile.gender || "", dob: dateInput(profile.dateOfBirth) };
  const [form, setForm] = useState(initial);
  const [error, setError] = useState(null);
  const change = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));
  const close = () => JSON.stringify(form) === JSON.stringify(initial) ? onClose() : Alert.alert("Discard changes?", "Your unsaved changes will be lost.", [{ text: "Keep editing", style: "cancel" }, { text: "Discard", style: "destructive", onPress: onClose }]);
  async function save() {
    try {
      const payload = personalPayload(form);
      setError(null);
      if (await state.savePersonal(payload)) onClose();
    } catch (reason) { setError(reason.message); }
  }
  return <ProfileModal title="Personal details" busy={state.busy} onClose={close}>
    <ProfileField label="First name" value={form.firstName} onChangeText={(value) => change("firstName", value)} editable={!state.busy} />
    <ProfileField label="Last name" value={form.lastName} onChangeText={(value) => change("lastName", value)} editable={!state.busy} />
    <ProfileChoices label="Gender" values={["MALE", "FEMALE", "OTHER"]} value={form.gender} onChange={(value) => change("gender", value)} disabled={Boolean(state.busy)} />
    <ProfileField label="Date of birth (YYYY-MM-DD)" placeholder="YYYY-MM-DD" value={form.dob} onChangeText={(value) => change("dob", value)} editable={!state.busy} autoCapitalize="none" maxLength={10} />
    <Text style={styles.muted}>A blank birth date keeps the saved date. Contact your salon manager to change your email, phone or work details.</Text>
    {(error || state.actionError) && <RequestFeedback title="Could not save" message={error || state.actionError} />}
    <AppButton label="Save details" onPress={save} loading={Boolean(state.busy)} />
  </ProfileModal>;
}
