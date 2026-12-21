import { useState, useEffect, useRef } from "react";
import {
  View,
  TextInput,
  FlatList,
  Pressable,
  Text,
  ScrollView,
  Modal,
  Keyboard,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useInfiniteQuery, keepPreviousData } from "@tanstack/react-query";
import { TopBar } from "../../components/TopBar";
import { Chip } from "../../components/Chip";
import { Icon } from "../../components/Icon";
import { Button } from "../../components/Button";
import { SalonCard } from "../../components/SalonCard";
import { AppText } from "../../components/AppText";
import { Skeleton, ErrorState, EmptyState } from "../../components/States";
import { useDebounce } from "../../hooks/useDebounce";
import { salonsApi } from "../../api/salons";
import { colors, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

// Small "x" shown at the end of an active filter chip.
const removeIcon = <Icon name="close" size={12} color="#FFFFFF" weight="bold" />;

const SORT_OPTIONS = {
  distance: { label: "Distance", icon: "location-outline" },
  rating: { label: "Rating", icon: "star-outline" },
  popularity: { label: "Popular", icon: "flame-outline" },
};

// What each search mode can do. The first sort is the default.
//  nearby   -> has your location, server filters and sorts everything
//  topRated -> always sorted by rating, so no sort choice and no rating filter
//  all      -> no location, so no sorting (newest first)
const MODE_CAPS = {
  nearby: { sorts: ["distance", "rating", "popularity"], ratingFilter: true },
  topRated: { sorts: [], ratingFilter: false },
  all: { sorts: [], ratingFilter: true },
};

export function SearchScreen() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  const { params } = useRoute();
  const mode = params?.mode; // "topRated" | "nearby" | undefined
  const coords = params?.coords || null;

  // "nearby" only works when we actually have GPS coordinates
  const searchMode = mode === "topRated" ? "topRated" : mode === "nearby" && coords ? "nearby" : "all";
  const caps = MODE_CAPS[searchMode];
  const defaultSort = caps.sorts[0] || null;

  // Keep selected category separate from free-text search so tapping a category filters by ServiceCategory
  const [selectedCategory, setSelectedCategory] = useState(() => {
    if (params?.categoryId || params?.categoryName || params?.category) {
      return {
        id: params?.categoryId || null,
        name: params?.categoryName || params?.category || "Category",
      };
    }
    return null;
  });

  // Debounce: wait 300ms after the last key press, and ignore a single character
  const [text, setText] = useState("");
  const debouncedText = useDebounce(text.trim(), 300);
  const searchText = debouncedText.length >= 2 ? debouncedText : "";

  const [top, setTop] = useState(false); // 4+ rating
  const [openNow, setOpenNow] = useState(false);
  const [sort, setSort] = useState(defaultSort);

  // Filter modal & draft state
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftSort, setDraftSort] = useState(defaultSort);
  const [draftTop, setDraftTop] = useState(false);
  const [draftOpenNow, setDraftOpenNow] = useState(false);

  const openFilterModal = () => {
    Keyboard.dismiss();
    setDraftSort(sort);
    setDraftTop(top);
    setDraftOpenNow(openNow);
    setFilterOpen(true);
  };

  const applyFilters = () => {
    setSort(draftSort);
    setTop(draftTop);
    setOpenNow(draftOpenNow);
    setFilterOpen(false);
  };

  const resetDraftFilters = () => {
    setDraftSort(defaultSort);
    setDraftTop(false);
    setDraftOpenNow(false);
  };

  const activeFilterCount =
    (top ? 1 : 0) + (openNow ? 1 : 0) + (sort !== defaultSort ? 1 : 0);

  const screenTitle =
    mode === "topRated" ? "Top Rated Salons" : mode === "nearby" ? "Nearby Salons" : "Search";

  // Everything the server needs. When any of this changes, the list starts again from page 1.
  const filters = {
    mode: searchMode,
    text: searchText,
    categoryId: selectedCategory?.id || null,
    categoryName: selectedCategory?.name || null,
    coords,
    minRating: top ? 4 : undefined,
    openNow,
    sort,
  };

  const {
    data,
    isLoading,
    isError,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["salons", "search", filters],
    queryFn: ({ pageParam }) => salonsApi.search(filters, pageParam),
    initialPageParam: undefined,
    getNextPageParam: (lastPage) => lastPage.nextPageParam,
    // Keep showing the old list while the new search loads (no flicker while typing)
    placeholderData: keepPreviousData,
  });

  const results = data ? data.pages.flatMap((page) => page.items) : [];
  const total = data?.pages[0]?.total;

  // Go back to the top whenever the search or filters change
  const listRef = useRef(null);
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [searchText, selectedCategory, top, openNow, sort]);

  // Pull to refresh
  const [pulling, setPulling] = useState(false);
  const onPullRefresh = async () => {
    setPulling(true);
    await refetch();
    setPulling(false);
  };

  // Endless scroll: load the next page when the user is near the bottom
  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) {
      fetchNextPage();
    }
  };

  const clearFilters = () => {
    setSelectedCategory(null);
    setTop(false);
    setOpenNow(false);
    setSort(defaultSort);
    setText("");
  };

  const hasFilters = activeFilterCount > 0 || selectedCategory !== null;

  // Pick the empty message that fits what the user did
  const renderEmpty = () => {
    // Don't flash "nothing found" while a new search is still loading
    if (isFetching) return null;

    if (hasFilters) {
      return (
        <EmptyState
          title="No salons match these filters"
          message={
            selectedCategory
              ? `No salons found for "${selectedCategory.name}" with these filters.`
              : "Try removing a filter to see more salons."
          }
          actionLabel="Clear filters"
          onAction={clearFilters}
        />
      );
    }
    if (searchText) {
      return (
        <EmptyState
          title={`No results for "${searchText}"`}
          message="Check the spelling, or try a salon name or city."
          actionLabel="Clear search"
          onAction={() => setText("")}
        />
      );
    }
    return (
      <EmptyState
        title="No salons around you yet"
        message="Check back soon - new salons are joining all the time."
      />
    );
  };

  // Bottom of the list: spinner, retry, or "end of list"
  const renderFooter = () => {
    if (isFetchingNextPage) {
      return (
        <View style={styles.footer}>
          <ActivityIndicator color={colors.primary} />
        </View>
      );
    }
    if (isFetchNextPageError) {
      return (
        <Pressable style={styles.footer} onPress={() => fetchNextPage()}>
          <Text style={styles.retryText}>Couldn't load more - tap to retry</Text>
        </Pressable>
      );
    }
    if (results.length > 0 && !hasNextPage) {
      return (
        <View style={styles.footer}>
          <Text style={styles.footerText}>You've seen all salons</Text>
        </View>
      );
    }
    return null;
  };

  // Count: use the server total when it has one, otherwise count what is loaded
  const countText = isLoading
    ? "Searching salons..."
    : `${total ?? results.length}${total == null && hasNextPage ? "+" : ""} ${
        (total ?? results.length) === 1 ? "salon" : "salons"
      } found`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <TopBar title={screenTitle} />
      <View style={styles.searchRow}>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder="Search salons, cities..."
            placeholderTextColor={colors.muted}
            returnKeyType="search"
          />
          {isFetching && !isFetchingNextPage && !isLoading ? (
            <ActivityIndicator size="small" color={colors.muted} />
          ) : null}
          {text ? (
            <Pressable onPress={() => setText("")}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          onPress={openFilterModal}
          style={[styles.filterBtn, activeFilterCount > 0 && styles.filterBtnActive]}
          accessibilityLabel="Open filters and sorting"
        >
          <Ionicons
            name="options-outline"
            size={18}
            color={activeFilterCount > 0 ? colors.white : colors.ink}
          />
          <Text style={[styles.filterBtnText, activeFilterCount > 0 && styles.filterBtnTextActive]}>
            Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
          </Text>
        </Pressable>
      </View>

      {hasFilters ? (
        <View style={{ height: 48, marginTop: 10 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, gap: 8, alignItems: "center" }}
          >
            {selectedCategory ? (
              <Chip
                label={selectedCategory.name}
                rightIcon={removeIcon}
                on
                onPress={() => setSelectedCategory(null)}
              />
            ) : null}
            {sort !== defaultSort ? (
              <Chip
                label={`Sort: ${SORT_OPTIONS[sort].label}`}
                rightIcon={removeIcon}
                on
                onPress={() => setSort(defaultSort)}
              />
            ) : null}
            {top ? (
              <Chip
                label="4+ rating"
                icon={<Icon name="favorite" size={14} color="#FFFFFF" weight="fill" />}
                rightIcon={removeIcon}
                on
                onPress={() => setTop(false)}
              />
            ) : null}
            {openNow ? (
              <Chip
                label="Open now"
                icon={<Icon name="clock" size={14} color="#FFFFFF" />}
                rightIcon={removeIcon}
                on
                onPress={() => setOpenNow(false)}
              />
            ) : null}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.countRow}>
        <AppText variant="h3" style={{ fontSize: 15.5 }}>
          {countText}
        </AppText>
        {sort ? <Text style={styles.sortCaption}>Sorted by {SORT_OPTIONS[sort].label}</Text> : null}
      </View>

      {isLoading ? (
        <View style={{ gap: 12, marginTop: 10 }}>
          <Skeleton style={{ height: 110, marginHorizontal: 20, borderRadius: 16 }} />
          <Skeleton style={{ height: 110, marginHorizontal: 20, borderRadius: 16 }} />
          <Skeleton style={{ height: 110, marginHorizontal: 20, borderRadius: 16 }} />
        </View>
      ) : isError && results.length === 0 ? (
        <ErrorState
          title="Couldn't load salons"
          message="Please check your connection and try again."
          onRetry={refetch}
        />
      ) : (
        <FlatList
          ref={listRef}
          data={results}
          keyExtractor={(s) => s.key}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 40 }}
          renderItem={({ item }) => (
            <SalonCard salon={item} onPress={() => nav.navigate("Salon", { id: item.id })} />
          )}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPullRefresh} />}
          ListEmptyComponent={renderEmpty}
          ListFooterComponent={renderFooter}
        />
      )}

      {/* Filter & Sort Bottom-Sheet Modal */}
      <Modal
        visible={filterOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setFilterOpen(false)}>
          <Pressable
            style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 28) }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.modalHeader}>
              <AppText variant="h3" style={{ fontSize: 17 }}>
                {caps.sorts.length > 0 ? "Sort & Filter" : "Filter"}
              </AppText>
              <Pressable onPress={() => setFilterOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </View>

            {caps.sorts.length > 0 ? (
              <>
                <AppText variant="eyebrow" style={styles.modalSectionTitle}>
                  Sort By
                </AppText>
                <View style={styles.optionRow}>
                  {caps.sorts.map((key) => {
                    const selected = draftSort === key;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => setDraftSort(key)}
                        style={[styles.optionPill, selected && styles.optionPillSelected]}
                      >
                        <Ionicons
                          name={SORT_OPTIONS[key].icon}
                          size={15}
                          color={selected ? colors.white : colors.ink}
                        />
                        <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                          {SORT_OPTIONS[key].label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}

            <AppText
              variant="eyebrow"
              style={[styles.modalSectionTitle, caps.sorts.length > 0 && { marginTop: 18 }]}
            >
              Filters
            </AppText>
            <View style={styles.optionRow}>
              {caps.ratingFilter ? (
                <Pressable
                  onPress={() => setDraftTop(!draftTop)}
                  style={[styles.optionPill, draftTop && styles.optionPillSelected]}
                >
                  <Icon name="favorite" size={16} color={draftTop ? colors.white : colors.gold} weight="fill" />
                  <Text style={[styles.optionText, draftTop && styles.optionTextSelected]}>
                    4+ Rating
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => setDraftOpenNow(!draftOpenNow)}
                style={[styles.optionPill, draftOpenNow && styles.optionPillSelected]}
              >
                <Icon name="clock" size={16} color={draftOpenNow ? colors.white : colors.inkSoft} />
                <Text style={[styles.optionText, draftOpenNow && styles.optionTextSelected]}>
                  Open Now
                </Text>
              </Pressable>
            </View>

            <View style={styles.modalActions}>
              <Button
                title="Reset"
                variant="outline"
                size="md"
                onPress={resetDraftFilters}
                style={{ flex: 1 }}
              />
              <Button
                title="Apply"
                size="md"
                onPress={applyFilters}
                style={{ flex: 1.5 }}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 20,
    marginTop: 10,
  },
  search: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.pill,
    paddingVertical: 4,
    paddingHorizontal: 16,
    ...shadow.card,
  },
  filterBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...shadow.card,
  },
  filterBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterBtnText: {
    ...fonts.bodyBold,
    fontSize: 13,
    color: colors.ink,
  },
  filterBtnTextActive: {
    color: colors.white,
  },
  input: { flex: 1, ...fonts.body, fontSize: 14, paddingVertical: 10, color: colors.ink },
  countRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  sortCaption: { ...fonts.body, fontSize: 12, color: colors.muted },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalSectionTitle: {
    marginBottom: 10,
    ...fonts.bodyBold,
  },
  optionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  optionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  optionPillSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  optionText: {
    ...fonts.bodyBold,
    fontSize: 13,
    color: colors.ink,
  },
  optionTextSelected: {
    color: colors.white,
  },
  modalActions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 24,
  },
  footer: { paddingVertical: 20, alignItems: "center" },
  footerText: { ...fonts.body, fontSize: 12.5, color: colors.muted },
  retryText: { ...fonts.bodyBold, fontSize: 13, color: colors.primary },
});
