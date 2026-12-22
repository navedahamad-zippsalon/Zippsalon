import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Switch, Alert, Linking } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../hooks/useAuth";
import { useWallet } from "../../hooks/useWallet";
import { useReferralSummary } from "../../hooks/useReferrals";
import { api, errorMessage } from "../../api/client";
import { notificationsApi } from "../../api/notifications";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useToast } from "../../components/Toast";
import { colors, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";
import { money } from "../../utils/format";
import { LINKS } from "../../constants/links";

function maskPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "").slice(-10);
  if (digits.length === 10) {
    return `${digits.slice(0, 2)}****${digits.slice(6)}`;
  }
  return phone || "";
}

function MenuRow({ icon, title, rightText, onPress, last }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        !last && styles.menuRowBorder,
        pressed && { backgroundColor: colors.surface2 },
      ]}
    >
      <View style={styles.iconBox}>
        <Icon name={icon} size={22} color={colors.primary} />
      </View>
      <Text style={styles.menuTitle}>{title}</Text>
      {rightText !== undefined && rightText !== null && rightText !== "" ? (
        <Text style={styles.menuRightText}>{String(rightText)}</Text>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </Pressable>
  );
}

function ToggleRow({ icon, title, value, onValueChange, last }) {
  return (
    <View style={[styles.menuRow, !last && styles.menuRowBorder]}>
      <View style={styles.iconBox}>
        <Icon name={icon} size={22} color={colors.primary} />
      </View>
      <Text style={styles.menuTitle}>{title}</Text>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: colors.line, true: colors.primary }}
        thumbColor={colors.white}
        ios_backgroundColor={colors.line}
      />
    </View>
  );
}

export function ProfileScreen() {
  const nav = useNavigation();
  const toast = useToast();
  const { user, signOut } = useAuth();

  const [bookingReminders, setBookingReminders] = useState(true);
  const [offersPromos, setOffersPromos] = useState(true);

  const { data: dashboard } = useQuery({
    queryKey: ["customer", "profile", "dashboard"],
    queryFn: async () => {
      const res = await api.get("/customer/profile/dashboard");
      return res.data?.data || {};
    },
  });

  const customer = {
    ...(dashboard?.customer || {}),
    ...(user || {}),
    avatar: user?.avatar || dashboard?.customer?.avatar || null,
  };

  useEffect(() => {
    const prefs = dashboard?.preferences || customer?.preferences || customer;
    if (typeof prefs?.bookingReminders === "boolean") {
      setBookingReminders(prefs.bookingReminders);
    }
    if (typeof prefs?.offersPromos === "boolean") {
      setOffersPromos(prefs.offersPromos);
    }
  }, [dashboard, customer]);

  const handleTogglePreference = async (key, nextValue, setter, prevValue) => {
    setter(nextValue);
    try {
      await notificationsApi.updatePreferences({ [key]: nextValue });
    } catch (err) {
      setter(prevValue);
      toast(errorMessage(err));
    }
  };
  const displayName =
    customer?.firstName || customer?.lastName
      ? `${customer.firstName || ""} ${customer.lastName || ""}`.trim()
      : "Valued Customer";

  const maskedPhone = maskPhone(customer?.phone);
  const email = customer?.email || "";
  const contactLine = [maskedPhone, email].filter(Boolean).join(" · ");

  // Wallet and referral numbers come from the same hooks as the Wallet and Referral screens,
  // so they always match. "—" shows until they have loaded.
  const { data: wallet } = useWallet();
  const { data: referralSummary } = useReferralSummary();
  const walletBalance = wallet?.balance;
  const visitsCount = Number(dashboard?.visitsCount ?? 0);
  const referralCount = referralSummary ? referralSummary.successfulReferrals : "—";
  const favoriteSalonsCount = Number(dashboard?.favoriteSalonsCount ?? 0);

  const savedAddresses = Array.isArray(dashboard?.savedAddresses) ? dashboard.savedAddresses : [];
  const defaultAddress = savedAddresses.find((a) => a.isDefault) || savedAddresses[0];
  const locationLabel = defaultAddress?.city || "Set location";

  const handleLogout = () => {
    Alert.alert("Log Out", "Are you sure you want to log out of your account?", [
      { text: "Cancel", style: "cancel" },
      { text: "Log Out", style: "destructive", onPress: signOut },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Header */}
        <View style={styles.headerBlock}>
          <Text style={styles.pageTitle}>Profile</Text>

          {/* User Info Row */}
          <Pressable
            onPress={() => nav.navigate("EditProfile")}
            style={({ pressed }) => [styles.userRow, pressed && { opacity: 0.8 }]}
          >
            <Avatar uri={customer?.avatar} name={displayName} size={56} style={{ marginRight: 14 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.userName} numberOfLines={1}>
                {displayName}
              </Text>
              {contactLine ? (
                <Text style={styles.userContact} numberOfLines={1}>
                  {contactLine}
                </Text>
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>

          {/* 3 Stat Cards */}
          <View style={styles.statsRow}>
            <Pressable style={styles.statCard} onPress={() => nav.navigate("Wallet")}>
              <Text style={styles.statVal}>{walletBalance === undefined ? "—" : money(walletBalance)}</Text>
              <Text style={styles.statLabel}>ZippCash</Text>
            </Pressable>
            <Pressable style={styles.statCard} onPress={() => nav.navigate("Bookings")}>
              <Text style={styles.statVal}>{visitsCount}</Text>
              <Text style={styles.statLabel}>Visits</Text>
            </Pressable>
            <Pressable style={styles.statCard} onPress={() => nav.navigate("Referral")}>
              <Text style={styles.statVal}>{referralCount}</Text>
              <Text style={styles.statLabel}>Referrals</Text>
            </Pressable>
          </View>
        </View>

        {/* MY ACCOUNT */}
        <Text style={styles.sectionLabel}>MY ACCOUNT</Text>
        <View style={styles.sectionGroup}>
          <MenuRow
            icon="user"
            title="Edit Profile"
            onPress={() => nav.navigate("EditProfile")}
          />
          <MenuRow
            icon="calendar"
            title="My Bookings"
            onPress={() => nav.navigate("Bookings")}
          />
          <MenuRow
            icon="wallet"
            title="My Wallet"
            rightText={walletBalance === undefined ? "" : money(walletBalance)}
            onPress={() => nav.navigate("Wallet")}
          />
          <MenuRow
            icon="referral"
            title="Invite & Earn"
            onPress={() => nav.navigate("Referral")}
          />
          <MenuRow
            icon="edit"
            title="My Reviews"
            onPress={() => nav.navigate("MyReviews")}
          />
          <MenuRow
            icon="favorite"
            title="Favorite Salons"
            rightText={favoriteSalonsCount}
            onPress={() => nav.navigate("FavoriteSalons")}
          />
          <MenuRow
            icon="pin"
            title="Saved Addresses"
            rightText={locationLabel}
            onPress={() => nav.navigate("SavedAddresses")}
            last
          />
        </View>

        {/* PREFERENCES */}
        <Text style={styles.sectionLabel}>PREFERENCES</Text>
        <View style={styles.sectionGroup}>
          <ToggleRow
            icon="notification"
            title="Booking reminders"
            value={bookingReminders}
            onValueChange={(val) =>
              handleTogglePreference("bookingReminders", val, setBookingReminders, bookingReminders)
            }
          />
          <ToggleRow
            icon="tag"
            title="Offers & promos"
            value={offersPromos}
            onValueChange={(val) =>
              handleTogglePreference("offersPromos", val, setOffersPromos, offersPromos)
            }
            last
          />
        </View>

        {/* LEGAL */}
        <Text style={styles.sectionLabel}>LEGAL</Text>
        <View style={styles.sectionGroup}>
          <MenuRow
            icon="privacy"
            title="Privacy Policy"
            onPress={() => Linking.openURL(LINKS.privacy)}
          />
          <MenuRow
            icon="terms"
            title="Terms & Conditions"
            onPress={() => Linking.openURL(LINKS.terms)}
            last
          />
        </View>

        {/* Log Out */}
        <View style={styles.footerBlock}>
          <Button
            title="Log Out"
            variant="outline"
            onPress={handleLogout}
            style={styles.logoutBtn}
            textStyle={{ color: colors.rose }}
          />
          <Text style={styles.versionText}>ZippSalon v1.0.0</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  headerBlock: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  pageTitle: {
    ...fonts.headingBold,
    fontSize: 28,
    color: colors.ink,
    marginBottom: 16,
  },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginBottom: 20,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.card,
  },
  avatarText: {
    ...fonts.headingBold,
    fontSize: 26,
    color: colors.white,
  },
  userName: {
    ...fonts.heavy,
    fontSize: 18,
    color: colors.ink,
  },
  userContact: {
    ...fonts.body,
    fontSize: 13,
    color: colors.muted,
    marginTop: 3,
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 24,
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: 16,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow.card,
  },
  statVal: {
    ...fonts.heavy,
    fontSize: 19,
    color: colors.primary,
  },
  statLabel: {
    ...fonts.body,
    fontSize: 12,
    color: colors.muted,
    marginTop: 4,
  },
  sectionLabel: {
    ...fonts.mono,
    fontSize: 11.5,
    color: colors.primary,
    letterSpacing: 1.6,
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  sectionGroup: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.line,
    marginBottom: 24,
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 14,
    backgroundColor: colors.surface,
  },
  menuRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: "#F2ECF4",
    alignItems: "center",
    justifyContent: "center",
  },
  menuTitle: {
    flex: 1,
    ...fonts.bodyBold,
    fontSize: 15,
    color: colors.ink,
  },
  menuRightText: {
    ...fonts.mono,
    fontSize: 14,
    color: colors.muted,
    marginRight: 4,
  },
  footerBlock: {
    paddingHorizontal: 20,
    marginTop: 4,
  },
  logoutBtn: {
    borderColor: colors.rose,
  },
  versionText: {
    ...fonts.body,
    fontSize: 12,
    color: colors.muted,
    textAlign: "center",
    marginTop: 18,
  },
});
