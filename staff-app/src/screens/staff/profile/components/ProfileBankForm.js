import { useState } from "react";
import { Alert, Text } from "react-native";
import AppButton from "../../../../components/AppButton";
import RequestFeedback from "../../../../components/RequestFeedback";
import { useStaffProfile } from "../context/StaffProfileContext";
import { bankPayload } from "../utils/profileHelpers";
import { ProfileChoices, ProfileField, profileStyles as styles } from "./ProfileUi";

export default function ProfileBankForm({ bank, onDone }) {
  const state = useStaffProfile();
  const initial = { accountHolderName: bank?.accountHolderName || "", bankName: bank?.bankName || "", accountNumber: "", ifscCode: bank?.ifscCode || "", accountType: bank?.accountType || "", branchName: bank?.branchName || "", upiId: bank?.upiId || "", upiName: bank?.upiName || "" };
  const [form, setForm] = useState(initial);
  const [error, setError] = useState(null);
  const change = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));
  async function save() {
    try {
      const payload = bankPayload(form, Boolean(bank));
      setError(null);
      if (await state.saveBank(payload)) onDone();
    } catch (reason) { setError(reason.message); }
  }
  function cancel() {
    if (JSON.stringify(initial) === JSON.stringify(form)) onDone();
    else Alert.alert("Discard changes?", "Your unsaved bank changes will be lost.", [{ text: "Keep editing", style: "cancel" }, { text: "Discard", style: "destructive", onPress: onDone }]);
  }
  return <>
    <Text style={styles.heading}>{bank ? "Edit bank details" : "Add bank details"}</Text>
    {[["accountHolderName", "Account holder name"], ["bankName", "Bank name"], ["accountNumber", bank ? "New account number (optional)" : "Account number"], ["ifscCode", "IFSC code"], ["branchName", "Branch name (optional)"], ["upiId", "UPI ID (optional)"], ["upiName", "UPI name (optional)"]].map(([key, label]) => <ProfileField key={key} label={label} value={form[key]} onChangeText={(value) => change(key, value)} editable={!state.busy} keyboardType={key === "accountNumber" ? "number-pad" : "default"} autoCapitalize={key === "upiId" ? "none" : key === "ifscCode" ? "characters" : "words"} autoCorrect={false} secureTextEntry={key === "accountNumber"} maxLength={key === "accountNumber" ? 20 : key === "ifscCode" ? 11 : key === "upiId" ? 320 : 120} />)}
    {bank && <Text style={styles.muted}>Leave the account number blank to keep the saved account. Clear optional UPI fields to remove them.</Text>}
    <ProfileChoices label="Account type" values={["SAVINGS", "CURRENT", "SALARY", "OTHER"]} value={form.accountType} onChange={(value) => change("accountType", value)} disabled={Boolean(state.busy)} />
    {(error || state.actionError) && <RequestFeedback title="Could not save bank details" message={error || state.actionError} />}
    <AppButton label="Save bank details" onPress={save} loading={Boolean(state.busy)} />
    <AppButton label="Cancel editing" secondary onPress={cancel} disabled={Boolean(state.busy)} />
  </>;
}
