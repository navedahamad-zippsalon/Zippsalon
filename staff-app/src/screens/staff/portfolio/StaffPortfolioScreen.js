import { useCallback, useState } from "react";
import { ActivityIndicator, AppState, FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import AppButton from "../../../components/AppButton";
import RequestFeedback from "../../../components/RequestFeedback";
import { staffColors as colors } from "../../../theme/staffTheme";
import { StaffPortfolioProvider, useStaffPortfolio } from "./context/StaffPortfolioContext";
import PortfolioPostCard from "./components/PortfolioPostCard";
import PortfolioPostDetails from "./components/PortfolioPostDetails";
import PortfolioComposer from "./components/PortfolioComposer";

export default function StaffPortfolioScreen() {
  return <StaffPortfolioProvider><PortfolioContent /></StaffPortfolioProvider>;
}

function PortfolioContent() {
  const portfolio = useStaffPortfolio();
  const { refresh } = portfolio;
  const [selected, setSelected] = useState(null);
  const [composer, setComposer] = useState(null);

  useFocusEffect(useCallback(() => {
    refresh();
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") refresh(); });
    return () => subscription.remove();
  }, [refresh]));

  function openComposer(post = null) {
    portfolio.clearActionError();
    setSelected(null);
    setComposer({ post });
  }

  return <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
    <FlatList
      data={portfolio.posts} numColumns={2} keyExtractor={(post) => String(post.id)}
      contentContainerStyle={styles.content} columnWrapperStyle={styles.row}
      refreshControl={<RefreshControl refreshing={portfolio.loading && portfolio.loaded} onRefresh={refresh} enabled={!portfolio.busy} tintColor={colors.primary} />}
      ListHeaderComponent={<View style={styles.header}>
        <Text style={styles.title}>Portfolio</Text>
        <Text style={styles.subtitle}>Show clients your best work</Text>
        <AppButton label="Create new post" onPress={() => openComposer()} disabled={Boolean(portfolio.busy)} />
        {portfolio.error && <RequestFeedback title="Could not load portfolio" message={portfolio.error} onRetry={refresh} disabled={portfolio.loading} />}
        {portfolio.loading && !portfolio.loaded && <ActivityIndicator color={colors.primary} size="large" />}
      </View>}
      renderItem={({ item }) => <PortfolioPostCard post={item} onPress={() => { portfolio.clearActionError(); setSelected(item); }} />}
      ListEmptyComponent={portfolio.loaded && !portfolio.loading && !portfolio.error ? <View style={styles.empty}><Text style={styles.emptyTitle}>Your work belongs here</Text><Text style={styles.subtitle}>Publish your first photo to start your portfolio.</Text></View> : null}
      ListFooterComponent={<View style={styles.footer}>
        {portfolio.pagination && portfolio.pagination.page < portfolio.pagination.totalPages && <AppButton label="Load more posts" onPress={portfolio.loadMore} loading={portfolio.loading} disabled={Boolean(portfolio.busy)} secondary />}
      </View>}
    />
    {selected && <PortfolioPostDetails post={portfolio.posts.find((post) => post.id === selected.id) || selected} onClose={() => setSelected(null)} onEdit={() => openComposer(portfolio.posts.find((post) => post.id === selected.id) || selected)} />}
    {composer && <PortfolioComposer post={composer.post} onClose={() => setComposer(null)} />}
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 32 },
  row: { gap: 12, marginBottom: 12 },
  header: { gap: 16, marginBottom: 20 },
  title: { color: colors.text, fontSize: 28, fontWeight: "800" },
  subtitle: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  empty: { paddingVertical: 50, alignItems: "center", gap: 12 },
  emptyTitle: { color: colors.text, fontSize: 19, fontWeight: "700" },
  footer: { marginTop: 12 },
});
