import { useMemo, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../components/Screen";
import { TopBar } from "../../components/TopBar";
import { Card } from "../../components/Card";
import { Chip } from "../../components/Chip";
import { Badge } from "../../components/Badge";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import { useWallet, useWalletTransactions, useReferralSummary } from "../../hooks";
import { colors, gradients, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";
import { formatTime, money } from "../../utils/format";

const FILTERS = [
  { key: "ALL", label: "All" },
  { key: "CREDIT", label: "Credits" },
  { key: "DEBIT", label: "Debits" },
  { key: "REFUND", label: "Refunds" },
];

// Which transactions each filter chip shows.
const FILTER_RULES = {
  ALL: () => true,
  CREDIT: (tx) => tx.direction === "in" && tx.type !== "REFUND",
  DEBIT: (tx) => tx.direction === "out",
  REFUND: (tx) => tx.type === "REFUND",
};

const isSameDay = (a, b) => a.toDateString() === b.toDateString();

// "Today", "Yesterday", or the month name like "November 2026".
function dayGroupLabel(dateInput) {
  const date = new Date(dateInput);
  if (isNaN(date.getTime())) return "Earlier";

  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (isSameDay(date, today)) return "Today";
  if (isSameDay(date, yesterday)) return "Yesterday";
  return date.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

// Turns a flat list into [{ label, items }] keeping the original order.
function groupTransactions(transactions) {
  const groups = [];
  transactions.forEach((tx) => {
    const label = dayGroupLabel(tx.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.label === label) {
      last.items.push(tx);
    } else {
      groups.push({ label, items: [tx] });
    }
  });
  return groups;
}

// Sign, colour and icon for money in, money out, or not sure.
const DIRECTION_LOOK = {
  in: { sign: "+", icon: "arrow-down-outline", color: colors.success, style: "txIconCredit" },
  out: { sign: "-", icon: "arrow-up-outline", color: colors.rose, style: "txIconDebit" },
  unknown: { sign: "", icon: "swap-horizontal-outline", color: colors.gold, style: "txIconNeutral" },
};

function WalletSkeleton() {
  return (
    <View style={styles.body}>
      <Skeleton width="100%" height={156} borderRadius={radius.lg} />
      <View style={styles.filterRow}>
        <Skeleton width={68} height={34} borderRadius={radius.pill} />
        <Skeleton width={82} height={34} borderRadius={radius.pill} />
        <Skeleton width={76} height={34} borderRadius={radius.pill} />
      </View>
      {[0, 1, 2].map((idx) => (
        <Skeleton key={idx} width="100%" height={72} borderRadius={radius.md} style={{ marginBottom: 10 }} />
      ))}
    </View>
  );
}

function TransactionRow({ tx, onOpenBooking }) {
  const look = DIRECTION_LOOK[tx.direction];
  const time = formatTime(tx.createdAt);

  return (
    <Pressable
      disabled={!tx.bookingId}
      onPress={() => onOpenBooking(tx.bookingId)}
      accessibilityLabel={`${tx.title}, ${look.sign}${money(tx.amount)}`}
    >
      <Card style={styles.txCard}>
        <View style={[styles.txIcon, styles[look.style]]}>
          <Ionicons name={look.icon} size={18} color={look.color} />
        </View>
        <View style={styles.txBody}>
          <Text style={styles.txTitle} numberOfLines={1}>
            {tx.title}
          </Text>
          <Text style={styles.txDate}>{time}</Text>
        </View>
        <View style={styles.txRight}>
          <Text style={[styles.txAmount, tx.direction === "in" ? styles.txAmountCredit : styles.txAmountDebit]}>
            {look.sign}
            {money(tx.amount)}
          </Text>
          {tx.status !== "COMPLETED" ? (
            <Badge label={tx.status} tone="gold" size="sm" style={{ marginTop: 4 }} />
          ) : null}
        </View>
      </Card>
    </Pressable>
  );
}

export function WalletScreen() {
  const nav = useNavigation();
  const [filter, setFilter] = useState("ALL");

  const walletQuery = useWallet();
  const txQuery = useWalletTransactions();
  const { data: referralSummary } = useReferralSummary();
  const pendingReward = referralSummary?.pendingReward ?? 0;

  const isLoading = walletQuery.isLoading || txQuery.isLoading;
  const isRefetching = walletQuery.isRefetching || txQuery.isRefetching;
  // Nothing to show at all: the balance never loaded.
  const failedToLoad = walletQuery.isError && !walletQuery.data;
  // We have saved data on screen, but the latest refresh failed (for example offline).
  const refreshFailed = (walletQuery.isError || txQuery.isError) && !failedToLoad;

  const refetchAll = () => {
    walletQuery.refetch();
    txQuery.refetch();
  };

  const balance = walletQuery.data?.balance ?? 0;

  const allTransactions = useMemo(() => {
    const full = txQuery.data || [];
    return full.length > 0 ? full : walletQuery.data?.transactions || [];
  }, [txQuery.data, walletQuery.data?.transactions]);

  const groups = useMemo(
    () => groupTransactions(allTransactions.filter(FILTER_RULES[filter])),
    [allTransactions, filter]
  );

  const openBooking = (bookingId) => nav.navigate("BookingDetail", { bookingId });

  return (
    <Screen refreshing={isRefetching} onRefresh={refetchAll}>
      <TopBar title="My Wallet" />

      {isLoading ? (
        <WalletSkeleton />
      ) : failedToLoad ? (
        <ErrorState
          title="Couldn't load wallet"
          message="Please check your connection and try again."
          onRetry={refetchAll}
        />
      ) : (
        <View style={styles.body}>
          {refreshFailed ? (
            <Text style={styles.staleBanner}>Couldn't refresh. Showing your last saved data.</Text>
          ) : null}

          {/* Balance Hero Card */}
          <LinearGradient
            colors={gradients.primary}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroCard}
          >
            <View style={styles.heroTop}>
              <View>
                <Text style={styles.heroEyebrow}>AVAILABLE BALANCE</Text>
                <Text style={styles.heroBalance}>{money(balance)}</Text>
              </View>
              <View style={styles.heroIconWrap}>
                <Ionicons name="wallet" size={24} color={colors.gold} />
              </View>
            </View>

            <View style={styles.heroActions}>
              <Pressable
                onPress={() => nav.navigate("Search")}
                style={({ pressed }) => [styles.heroBtn, pressed && { opacity: 0.85 }]}
              >
                <Ionicons name="sparkles-outline" size={15} color={colors.white} />
                <Text style={styles.heroBtnText}>Book & Redeem</Text>
              </Pressable>
              <Pressable
                onPress={() => nav.navigate("Referral")}
                style={({ pressed }) => [styles.heroBtn, styles.heroBtnGold, pressed && { opacity: 0.85 }]}
              >
                <Ionicons name="gift-outline" size={15} color={colors.ink} />
                <Text style={[styles.heroBtnText, { color: colors.ink }]}>Invite & Earn</Text>
              </Pressable>
            </View>
          </LinearGradient>

          {pendingReward > 0 ? (
            <Text style={styles.pendingReward}>{money(pendingReward)} referral reward pending</Text>
          ) : null}

          {/* Filter Chips */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Transactions</Text>
          </View>
          <View style={styles.filterRow}>
            {FILTERS.map((f) => (
              <Chip key={f.key} label={f.label} on={filter === f.key} onPress={() => setFilter(f.key)} />
            ))}
          </View>

          {/* Transactions List, grouped by day */}
          {groups.length === 0 ? (
            <EmptyState
              icon="wallet"
              title={filter === "ALL" ? "No transactions yet" : "Nothing here"}
              message={
                filter === "ALL"
                  ? "Invite friends or book a service to earn wallet rewards."
                  : "No transactions match this filter."
              }
              actionLabel={filter === "ALL" ? "Invite & Earn" : "Show All"}
              onAction={() => (filter === "ALL" ? nav.navigate("Referral") : setFilter("ALL"))}
            />
          ) : (
            <View style={styles.txList}>
              {groups.map((group) => (
                <View key={group.label} style={styles.txList}>
                  <Text style={styles.groupLabel}>{group.label.toUpperCase()}</Text>
                  {group.items.map((tx) => (
                    <TransactionRow key={tx.id} tx={tx} onOpenBooking={openBooking} />
                  ))}
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  heroCard: {
    borderRadius: radius.lg,
    padding: 20,
    ...shadow.pop,
  },
  heroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  heroEyebrow: {
    ...fonts.monoBold,
    fontSize: 10.5,
    letterSpacing: 1,
    color: colors.onDark,
  },
  heroBalance: {
    ...fonts.headingBold,
    fontSize: 34,
    color: colors.white,
    marginTop: 4,
  },
  heroIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.whiteSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  heroActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 18,
  },
  heroBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.whiteSoft,
  },
  heroBtnGold: {
    backgroundColor: colors.goldTint,
  },
  heroBtnText: {
    ...fonts.bodyBold,
    fontSize: 12.5,
    color: colors.white,
  },
  sectionHeader: {
    marginTop: 22,
    marginBottom: 10,
  },
  sectionTitle: {
    ...fonts.headingBold,
    fontSize: 18,
    color: colors.ink,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
    marginTop: 4,
  },
  txList: {
    gap: 10,
  },
  pendingReward: {
    ...fonts.bodyBold,
    fontSize: 12.5,
    color: colors.muted,
    textAlign: "center",
    marginTop: 12,
  },
  groupLabel: {
    ...fonts.monoBold,
    fontSize: 10.5,
    letterSpacing: 1,
    color: colors.muted,
    marginTop: 8,
  },
  staleBanner: {
    ...fonts.body,
    fontSize: 12,
    color: colors.muted,
    textAlign: "center",
    paddingVertical: 8,
  },
  txIconNeutral: {
    backgroundColor: colors.goldTint,
  },
  txCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 12,
  },
  txIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  txIconCredit: {
    backgroundColor: colors.successTint,
  },
  txIconDebit: {
    backgroundColor: colors.roseTint,
  },
  txBody: {
    flex: 1,
  },
  txTitle: {
    ...fonts.bodyBold,
    fontSize: 13.5,
    color: colors.ink,
  },
  txDate: {
    ...fonts.body,
    fontSize: 11.5,
    color: colors.muted,
    marginTop: 2,
  },
  txRight: {
    alignItems: "flex-end",
  },
  txAmount: {
    ...fonts.monoBold,
    fontSize: 14,
  },
  txAmountCredit: {
    color: colors.successText,
  },
  txAmountDebit: {
    color: colors.ink,
  },
});
