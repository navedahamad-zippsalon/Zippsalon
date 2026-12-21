import { useEffect, useRef, useState } from "react";
import { feedApi } from "../../api/feed";

// A post must stay on screen this long before it counts as a view.
const VIEW_DELAY_MS = 1000;

// Works out which post is on screen right now, and records a view for every post
// the user actually looks at (at least 70% visible for 1 second, once per post).
//
// Pass `onViewableItemsChanged` and `viewabilityConfig` straight to the FlatList.
// `visiblePostId` is the post on screen, used to decide which reel plays.
export function useVisiblePost() {
  const [visiblePostId, setVisiblePostId] = useState(null);
  // Posts already counted this session, so we don't send the same view twice.
  const viewedIds = useRef(new Set());
  // Posts on screen that are waiting out the 1-second delay: postId -> timer
  const pendingViews = useRef(new Map());

  function countView(postId) {
    pendingViews.current.delete(postId);
    viewedIds.current.add(postId);
    feedApi.view(postId).catch(() => {
      // Let it be counted again next time it shows up.
      viewedIds.current.delete(postId);
    });
  }

  function handleViewableItemsChanged({ viewableItems }) {
    const idsOnScreen = viewableItems.filter((entry) => entry.isViewable).map((entry) => entry.item.id);
    setVisiblePostId(idsOnScreen[0] ?? null);

    // A post that scrolled away before 1 second does not count.
    for (const [postId, timer] of pendingViews.current) {
      if (!idsOnScreen.includes(postId)) {
        clearTimeout(timer);
        pendingViews.current.delete(postId);
      }
    }

    // Start the 1-second timer for posts that just came on screen.
    for (const postId of idsOnScreen) {
      if (viewedIds.current.has(postId) || pendingViews.current.has(postId)) continue;
      pendingViews.current.set(postId, setTimeout(() => countView(postId), VIEW_DELAY_MS));
    }
  }

  // FlatList does not allow these two to change after the first render, so we keep
  // the very first versions in refs. They only touch refs and state setters, so that is safe.
  const onViewableItemsChanged = useRef(handleViewableItemsChanged).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 70 }).current;

  // Stop any waiting timers when the screen goes away.
  useEffect(() => {
    const timers = pendingViews.current;
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, []);

  return { visiblePostId, onViewableItemsChanged, viewabilityConfig };
}
