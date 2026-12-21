import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { feedApi, followApi } from "../../api/feed";
import { salonsApi } from "../../api/salons";

const PAGE_SIZE = 10;
// Following and Nearby load posts salon by salon, so we cap how many salons we ask for.
const MAX_SALONS = 10;
// Posts stay fresh for a minute, so switching tabs does not refetch every time.
const STALE_TIME = 60 * 1000;

// All feed queries start with "feed", so a like or a report can update every tab at once.
export const feedKeys = {
  all: ["feed"],
  forYou: ["feed", "foryou"],
  following: (salonIds) => ["feed", "following", salonIds],
  nearby: (coords) => ["feed", "nearby", coords?.latitude ?? null, coords?.longitude ?? null],
};

export const followedSalonsKey = ["customer", "followedSalons"];

// Loads the first page of posts from each salon and merges them, newest first.
// One salon failing does not break the whole list.
async function loadPostsFromSalons(salonIds) {
  const ids = salonIds.slice(0, MAX_SALONS);
  if (ids.length === 0) return [];

  const results = await Promise.allSettled(
    ids.map((salonId) => feedApi.list({ salonId, limit: PAGE_SIZE }))
  );

  const loaded = results.filter((result) => result.status === "fulfilled");
  if (loaded.length === 0) {
    // Every request failed (for example, no internet), so show the error state.
    throw results[0].reason;
  }

  const postsById = new Map();
  for (const result of loaded) {
    for (const post of result.value.posts) {
      postsById.set(post.id, post);
    }
  }

  return [...postsById.values()].sort(
    (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
  );
}

// The IDs of salons the customer follows. Also used by the Follow chip.
export function useFollowedSalons() {
  return useQuery({
    queryKey: followedSalonsKey,
    queryFn: followApi.followedSalonIds,
    staleTime: STALE_TIME,
  });
}

// For You: every published post, newest first, loaded 10 at a time.
function useForYouFeed(enabled) {
  return useInfiniteQuery({
    queryKey: feedKeys.forYou,
    queryFn: ({ pageParam }) => feedApi.list({ page: pageParam, limit: PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    enabled,
    staleTime: STALE_TIME,
  });
}

// Following: posts from the salons the customer follows.
function useFollowingFeed(enabled) {
  const followed = useFollowedSalons();
  const salonIds = followed.data || [];

  const posts = useQuery({
    queryKey: feedKeys.following(salonIds),
    queryFn: () => loadPostsFromSalons(salonIds),
    enabled: enabled && followed.isSuccess,
    staleTime: STALE_TIME,
    // After a follow/unfollow the salon list changes; keep showing the old posts
    // while the new list loads, instead of flashing the loading skeleton.
    placeholderData: keepPreviousData,
  });

  return { posts, followed };
}

// Nearby: posts from the closest salons. Waits until we have the user's location.
function useNearbyFeed(enabled, coords) {
  return useQuery({
    queryKey: feedKeys.nearby(coords),
    queryFn: async () => {
      const salons = await salonsApi.nearby(coords, { limit: MAX_SALONS });
      return loadPostsFromSalons(salons.map((salon) => salon.id).filter(Boolean));
    },
    enabled: enabled && Boolean(coords),
    staleTime: STALE_TIME,
    // Keep showing the old posts if the location changes slightly.
    placeholderData: keepPreviousData,
  });
}

// Returns the posts for the selected tab ("foryou" | "following" | "nearby")
// in one simple shape, so the screen does not need to know where they came from.
export function useFeed(tab, coords) {
  const forYou = useForYouFeed(tab === "foryou");
  const following = useFollowingFeed(tab === "following");
  const nearby = useNearbyFeed(tab === "nearby", coords);

  if (tab === "foryou") {
    return {
      posts: forYou.data?.pages.flatMap((page) => page.posts) ?? [],
      isLoading: forYou.isPending,
      isError: forYou.isError,
      error: forYou.error,
      isRefreshing: forYou.isRefetching && !forYou.isFetchingNextPage,
      refresh: forYou.refetch,
      hasMore: Boolean(forYou.hasNextPage),
      isLoadingMore: forYou.isFetchingNextPage,
      loadMore: () => {
        if (forYou.hasNextPage && !forYou.isFetchingNextPage) forYou.fetchNextPage();
      },
    };
  }

  if (tab === "following") {
    const { posts, followed } = following;
    return {
      posts: posts.data ?? [],
      isLoading: followed.isPending || (followed.isSuccess && posts.isPending),
      isError: followed.isError || posts.isError,
      error: followed.error || posts.error,
      isRefreshing: posts.isRefetching || followed.isRefetching,
      refresh: async () => {
        // Refetching the followed salons also refetches their posts when the list changed.
        await followed.refetch();
        await posts.refetch();
      },
      hasMore: false,
      isLoadingMore: false,
      loadMore: () => {},
    };
  }

  // Nearby. Without coords the query is idle; the screen shows the location state instead.
  return {
    posts: nearby.data ?? [],
    isLoading: Boolean(coords) && nearby.isPending,
    isError: nearby.isError,
    error: nearby.error,
    isRefreshing: nearby.isRefetching,
    refresh: nearby.refetch,
    hasMore: false,
    isLoadingMore: false,
    loadMore: () => {},
  };
}
