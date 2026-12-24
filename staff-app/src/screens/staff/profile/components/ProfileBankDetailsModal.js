import { useState } from "react";
import { Alert, Image, Text, View } from "react-native";
import AppButton from "../../../../components/AppButton";
import RequestFeedback from "../../../../components/RequestFeedback";
import { useStaffProfile } from "../context/StaffProfileContext";
import ProfileBankForm from "./ProfileBankForm";
import { ProfileModal, ProfileRow, ProfileSectionState, profileStyles as styles } from "./ProfileUi";

export default function ProfileBankDetailsModal({ onClose }) {
  const state = useStaffProfile();
  const [editing, setEditing] = useState(false);
  const [qrFailed, setQrFailed] = useState(false);
  const bank = state.bank;
  function remove() {
    Alert.alert("Delete bank details?", "This removes your saved bank and UPI details.", [
      { text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: state.removeBank },
    ]);
  }
  function close() {
    if (editing) Alert.alert("Discard bank changes?", "Your unsaved changes will be lost.", [{ text: "Keep editing", style: "cancel" }, { text: "Discard", style: "destructive", onPress: onClose }]);
    else onClose();
  }
  return <ProfileModal title="Bank & UPI" busy={state.busy} onClose={close}>
    <ProfileSectionState loading={state.loading.bank || (bank === undefined && !state.errors.bank)} error={state.errors.bank} onRetry={() => state.load("bank")}>
      {editing ? <ProfileBankForm bank={bank} onDone={() => { setEditing(false); state.clearFeedback(); }} /> : bank !== undefined && <>
        {state.notice && <Text accessibilityLiveRegion="polite" style={styles.text}>{state.notice}</Text>}
        {state.actionError && <RequestFeedback title="Bank details update" message={state.actionError} />}
        {bank ? <>
          <View style={styles.card}><Text style={styles.heading}>{bank.bankName}</Text>
            {[["Account holder", bank.accountHolderName], ["Account number", bank.accountNumber], ["IFSC", bank.ifscCode], ["Account type", bank.accountType], ["Branch", bank.branchName], ["UPI ID", bank.upiId], ["UPI name", bank.upiName]].map(([label, value]) => <ProfileRow key={label} label={label} value={value} />)}
            {typeof bank.isVerified === "boolean" && <ProfileRow label="Verification" value={bank.isVerified ? "Verified" : "Not verified"} />}
          </View>
          {!!bank.upiId && <AppButton label="Generate UPI QR" secondary onPress={() => { setQrFailed(false); state.generateQr(); }} disabled={Boolean(state.busy)} loading={state.busy === "Generating QR"} />}
          {bank.qrCode?.startsWith("data:image/png;base64,") && !qrFailed && <View style={styles.card}><Text style={styles.heading}>Your UPI QR</Text><Image source={{ uri: bank.qrCode }} style={{ width: 220, height: 220, alignSelf: "center" }} resizeMode="contain" onError={() => setQrFailed(true)} accessibilityLabel="UPI payment QR code" /><Text style={styles.muted}>{bank.upiId}</Text></View>}
          {qrFailed && <Text style={styles.muted}>QR image could not be displayed. Try generating it again.</Text>}
          <AppButton label="Edit bank details" secondary disabled={Boolean(state.busy)} onPress={() => { state.clearFeedback(); setEditing(true); }} />
          <AppButton label="Delete bank details" secondary disabled={Boolean(state.busy)} loading={state.busy === "Deleting bank details"} onPress={remove} />
        </> : <Text style={styles.text}>No bank details saved.</Text>}
        {!bank && <AppButton label="Add bank details" disabled={Boolean(state.busy)} onPress={() => { state.clearFeedback(); setEditing(true); }} />}
        <AppButton label="Refresh bank details" secondary disabled={Boolean(state.busy)} onPress={() => { setQrFailed(false); state.load("bank"); }} />
      </>}
    </ProfileSectionState>
  </ProfileModal>;
}
