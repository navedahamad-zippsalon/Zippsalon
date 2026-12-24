import { Text, View } from "react-native";
import { ProfileRow, profileStyles as styles } from "./ProfileUi";
import { profileDate, present } from "../utils/profileHelpers";

export default function ProfileInformationCard({ profile }) {
  const personal = [["Email", profile.email], ["Phone", profile.phone ? [profile.countryCode, profile.phone].filter(Boolean).join(" ") : null], ["Gender", profile.gender], ["Date of birth", profileDate(profile.dateOfBirth)]];
  const work = [["About", profile.bio], ["Experience", profile.experience], ["Specializations", profile.specializations?.join(", ")], ["Working days", profile.availability], ["Working hours", profile.workingHours], ["Break hours", profile.breakHours], ["Commission rate", profile.commissionRate], ["Salon address", profile.salon?.address]];
  return <>{[["Personal information", personal], ["Work information", work]].map(([title, rows]) => rows.some(([, value]) => present(value)) && <View key={title} style={styles.card}><Text style={styles.heading}>{title}</Text>{rows.map(([label, value]) => <ProfileRow key={label} label={label} value={value} />)}</View>)}</>;
}
