import { useEffect, useState } from "react";
import { View, Text, Share, Pressable, Platform, StyleSheet } from "react-native";
import { useRoute } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../components/Screen";
import { TopBar } from "../../components/TopBar";
import { Card } from "../../components/Card";
import { Badge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { TextField } from "../../components/TextField";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import { useToast } from "../../components/Toast";
import {
  useReferralSummary,
  useReferralHistory,
  useValidateReferral,
  useApplyReferral,
} from "../../hooks/useReferrals";
import { referralErrorMessage } from "../../api/errors";
import { rewardTiming } from "../../api/mappers";
import { cleanReferralCode, REFERRAL_CODE_LENGTH } from "../../navigation/ref";
import { colors, gradients, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";
import { formatDate, money } from "../../utils/format";

// After this many failed attempts the Apply button pauses for a short time.
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_SECONDS = 30;

function ReferralSkeleton() {
  return (
    <View style={styles.body}>
      <Skeleton width="100%" height={200} borderRadius={radius.lg} />
      <Skeleton width="100%" height={124} borderRadius={radius.md} style={{ marginTop: 18 }} />
      <Skeleton width="100%" height={76} borderRadius={radius.md} style={{ marginTop: 18 }} />
    </View>
  );
}

// Plain sentence about who gets what, for example:
// "Your friend gets ₹25 and you get ₹10 in wallet credits right after the code is applied."
function describeReward(campaign) {
  const parts = [];
  if (campaign.friendReward > 0) parts.push(`your friend gets ${money(campaign.friendReward)}`);
  if (campaign.myReward > 0) parts.push(`you get ${money(campaign.myReward)}`);
  if (parts.length === 0) return "";

  const sentence = `${parts.join(" and ")} in wallet credits ${rewardTiming(campaign.condition)}.`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

// What to tell the user about the code they typed.
// The server already words its errors clearly (own code, already used, invalid).
function describeCode(lookup) {
  if (lookup.isFetching) return { checking: true };
  if (lookup.isError) return { error: referralErrorMessage(lookup.error) };
  if (lookup.data) return { reward: lookup.data.friendReward };
  return {};
}

export function ReferralScreen() {
  const toast = useToast();
  const route = useRoute();

  const summaryQuery = useReferralSummary();
  const history = useReferralHistory();
  const applyMutation = useApplyReferral();
  const summary = summaryQuery.data;
  const campaign = summary?.campaign;

  // A code from a referral link arrives as a route param.
  const [friendCode, setFriendCode] = useState(cleanReferralCode(route.params?.code));
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [isLocked, setIsLocked] = useState(false);

  const lookup = useValidateReferral(friendCode);
  const codeInfo = describeCode(lookup);
  const canApply = friendCode.length === REFERRAL_CODE_LENGTH && !codeInfo.error && !codeInfo.checking;

  // The link may open this screen again with a new code.
  useEffect(() => {
    if (route.params?.code) setFriendCode(cleanReferralCode(route.params.code));
  }, [route.params?.code]);

  const refreshAll = () => {
    summaryQuery.refetch();
    history.refetch();
  };

  const handleCopy = async () => {
    await Clipboard.setStringAsync(summary.code);
    if (Platform.OS !== "web") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    toast(`Copied code ${summary.code}`, "success");
  };

  const handleShare = async () => {
    const rewardText = campaign.friendReward > 0 ? ` and get ${money(campaign.friendReward)} in your wallet` : "";
    try {
      await Share.share({
        message: `Join me on ZippSalon! Use my invite code ${summary.code}${rewardText}. ${summary.link}`,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  // Tells the user if the reward is already in the wallet or will come later.
  const showAppliedMessage = (applied) => {
    if (applied.reward <= 0) {
      toast("Referral code applied", "success");
    } else if (applied.rewardPaid) {
      toast(`${money(applied.reward)} added to your wallet!`, "success");
    } else {
      toast(`${money(applied.reward)} will be added ${rewardTiming(applied.condition)}.`, "success");
    }
  };

  // Too many wrong tries pause the button for a short time.
  const countFailedAttempt = () => {
    const attempts = failedAttempts + 1;
    if (attempts < MAX_FAILED_ATTEMPTS) {
      setFailedAttempts(attempts);
      return;
    }
    setFailedAttempts(0);
    setIsLocked(true);
    setTimeout(() => setIsLocked(false), LOCK_SECONDS * 1000);
  };

  const handleApply = () => {
    if (isLocked) {
      toast("Too many tries. Please wait a moment.", "error");
      return;
    }

    applyMutation.mutate(friendCode, {
      onSuccess: (applied) => {
        setFriendCode("");
        setFailedAttempts(0);
        showAppliedMessage(applied);
      },
      onError: (err) => {
        countFailedAttempt();
        toast(referralErrorMessage(err), "error");
      },
    });
  };

  return (
    <Screen refreshing={summaryQuery.isRefetching} onRefresh={refreshAll}>
      <TopBar title="Invite & Earn" />

      {summaryQuery.isLoading ? (
        <ReferralSkeleton />
      ) : !summary ? (
        <ErrorState
          title="Couldn't load referrals"
          message="Please check your connection and try again."
          onRetry={refreshAll}
        />
      ) : (
        <View style={styles.body}>
          {/* Invite Hero */}
          <LinearGradient
            colors={gradients.brand}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroCard}
          >
            <View style={styles.heroHeader}>
              <Text style={styles.heroEyebrow}>REFER A FRIEND</Text>
              {summary.totalEarned > 0 ? (
                <View style={styles.earnedPill}>
                  <Text style={styles.earnedText}>Earned {money(summary.totalEarned)}</Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.heroTitle}>Give beauty, get rewarded</Text>
            <Text style={styles.heroSub}>
              {campaign.isActive
                ? describeReward(campaign)
                : "Referral rewards are paused right now. Your code will work again when a campaign starts."}
            </Text>
            {summary.successfulReferrals > 0 || summary.pendingReward > 0 ? (
              <Text style={styles.heroSub}>
                {summary.successfulReferrals} successful
                {summary.pendingReward > 0 ? ` · ${money(summary.pendingReward)} pending` : ""}
              </Text>
            ) : null}

            <View style={styles.codeBox}>
              <Pressable onPress={handleCopy} style={{ flex: 1 }}>
                <Text style={styles.codeLabel}>YOUR INVITE CODE</Text>
                <Text style={styles.codeValue}>{summary.code}</Text>
              </Pressable>
              <View style={styles.codeActions}>
                <Pressable
                  onPress={handleCopy}
                  accessibilityLabel="Copy invite code"
                  style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.75 }]}
                >
                  <Ionicons name="copy-outline" size={18} color={colors.white} />
                </Pressable>
                <Pressable
                  onPress={handleShare}
                  accessibilityLabel="Share invite code"
                  style={({ pressed }) => [styles.iconBtn, styles.shareBtn, pressed && { opacity: 0.8 }]}
                >
                  <Ionicons name="share-social-outline" size={18} color={colors.ink} />
                </Pressable>
              </View>
            </View>
          </LinearGradient>

          {/* Apply Friend's Code */}
          <Card style={styles.applyCard}>
            {history.hasJoinedWithCode ? (
              <>
                <Text style={styles.sectionTitle}>You joined with a friend's code</Text>
                <Text style={styles.applySub}>Your welcome reward is tracked in the history below.</Text>
              </>
            ) : (
              <>
                <Text style={styles.sectionTitle}>Have a friend's code?</Text>
                <Text style={styles.applySub}>
                  Enter the {REFERRAL_CODE_LENGTH}-character invite code to claim your welcome reward.
                </Text>
                <View style={styles.applyRow}>
                  <TextField
                    value={friendCode}
                    onChangeText={(text) => setFriendCode(cleanReferralCode(text))}
                    placeholder="Enter invite code"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={REFERRAL_CODE_LENGTH}
                    clearable
                    error={codeInfo.error}
                    helperText={
                      codeInfo.checking
                        ? "Checking code..."
                        : codeInfo.reward
                          ? `Valid code. You'll get ${money(codeInfo.reward)}`
                          : undefined
                    }
                    containerStyle={{ flex: 1, marginBottom: 0 }}
                  />
                  <Button
                    title="Apply"
                    size="sm"
                    onPress={handleApply}
                    disabled={!canApply || isLocked}
                    loading={applyMutation.isPending}
                    style={styles.applyBtn}
                  />
                </View>
              </>
            )}
          </Card>

          {/* Referral History */}
          <Text style={[styles.sectionTitle, { marginTop: 22, marginBottom: 10 }]}>
            Referral History
          </Text>

          {history.isLoading ? (
            <Skeleton width="100%" height={72} borderRadius={radius.md} />
          ) : history.items.length === 0 ? (
            <EmptyState
              icon="referral"
              title="No referrals yet"
              message="Share your invite code above to start earning wallet credits."
            />
          ) : (
            <View style={styles.historyList}>
              {history.items.map((item) => (
                <Card key={item.id} style={styles.historyCard}>
                  <View style={styles.historyLeft}>
                    <Text style={styles.historyCode}>{item.friendName}</Text>
                    <Text style={styles.historyMeta}>
                      {item.iInvited ? "Joined with your code" : "Invited you"} · {formatDate(item.date)}
                    </Text>
                  </View>
                  <View style={styles.historyRight}>
                    <Badge
                      label={item.status}
                      tone={item.status === "REWARDED" ? "success" : "gold"}
                      size="sm"
                    />
                    {item.reward > 0 ? <Text style={styles.historyReward}>{money(item.reward)}</Text> : null}
                  </View>
                </Card>
              ))}

              {history.hasNextPage ? (
                <Button
                  title="Show more"
                  variant="outline"
                  size="sm"
                  onPress={() => history.fetchNextPage()}
                  loading={history.isFetchingNextPage}
                />
              ) : null}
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
  heroHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  heroEyebrow: {
    ...fonts.monoBold,
    fontSize: 10.5,
    letterSpacing: 1,
    color: colors.onDark,
  },
  earnedPill: {
    backgroundColor: colors.whiteSoft,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
  },
  earnedText: {
    ...fonts.bodyBold,
    fontSize: 11,
    color: colors.white,
  },
  heroTitle: {
    ...fonts.headingBold,
    fontSize: 24,
    color: colors.white,
    marginTop: 10,
  },
  heroSub: {
    ...fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.onDark,
    marginTop: 6,
  },
  codeBox: {
    marginTop: 18,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: "rgba(0, 0, 0, 0.22)",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  codeLabel: {
    ...fonts.mono,
    fontSize: 9.5,
    color: colors.onDark,
    letterSpacing: 0.6,
  },
  codeValue: {
    ...fonts.monoBold,
    fontSize: 15,
    color: colors.white,
    marginTop: 2,
  },
  codeActions: {
    flexDirection: "row",
    gap: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.whiteSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  shareBtn: {
    backgroundColor: colors.goldTint,
  },
  applyCard: {
    marginTop: 16,
    padding: 16,
  },
  sectionTitle: {
    ...fonts.headingBold,
    fontSize: 17,
    color: colors.ink,
  },
  applySub: {
    ...fonts.body,
    fontSize: 12.5,
    color: colors.muted,
    marginTop: 4,
    marginBottom: 12,
  },
  applyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  applyBtn: {
    height: 46,
    paddingHorizontal: 18,
  },
  historyList: {
    gap: 10,
  },
  historyCard: {
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  historyLeft: {
    flex: 1,
    paddingRight: 12,
  },
  historyCode: {
    ...fonts.monoBold,
    fontSize: 13.5,
    color: colors.ink,
  },
  historyMeta: {
    ...fonts.body,
    fontSize: 11.5,
    color: colors.muted,
    marginTop: 3,
  },
  historyRight: {
    alignItems: "flex-end",
  },
  historyReward: {
    ...fonts.monoBold,
    fontSize: 13,
    color: colors.successText,
    marginTop: 5,
  },
});
