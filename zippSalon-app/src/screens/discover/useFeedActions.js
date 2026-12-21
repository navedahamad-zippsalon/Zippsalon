import { useCallback, useRef } from "react";
import { Share } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { feedApi, followApi, feedErrorMessage } from "../../api/feed";
import { useToast } from "../../components/Toast";
import { feedKeys, followedSalonsKey } from "./useFeed";
import { updatePostInFeeds, removePostFromFeeds } from "./feedCache";

// Everything a user can do with a post: like, follow, share, report, and keep the
// comment count in sync. Changes show on screen first, then go to the server;
// if the server call fails, the change is undone and a toast explains why.
export function useFeedActions() {
  const queryClient = useQueryClient();
  const toast = useToast();
  // Posts whose like request is still running. Taps on them are ignored until it finishes.
  const likesInProgress = useRef(new Set());

  const toggleLike = useCallback(async (post) => {
    if (likesInProgress.current.has(post.id)) return;
    likesInProgress.current.add(post.id);

    const wasLiked = post.isLiked;
    updatePostInFeeds(queryClient, post.id, (current) => ({
      isLiked: !wasLiked,
      likeCount: Math.max(0, current.likeCount + (wasLiked ? -1 : 1)),
    }));

    try {
      const result = wasLiked ? await feedApi.unlike(post.id) : await feedApi.like(post.id);
      // The server says what the real state is. If it differs (e.g. liked on another
      // device), trust the server.
      if (typeof result?.liked === "boolean" && result.liked === wasLiked) {
        updatePostInFeeds(queryClient, post.id, (current) => ({
          isLiked: result.liked,
          likeCount: Math.max(0, current.likeCount + (result.liked ? 1 : -1)),
        }));
      }
    } catch (error) {
      updatePostInFeeds(queryClient, post.id, (current) => ({
        isLiked: wasLiked,
        likeCount: Math.max(0, current.likeCount + (wasLiked ? 1 : -1)),
      }));
      toast(feedErrorMessage(error), "error");
    } finally {
      likesInProgress.current.delete(post.id);
    }
  }, [queryClient, toast]);

  const toggleFollow = useCallback(async (post) => {
    const salonId = post.salon.id;
    if (!salonId) return;

    const previousIds = queryClient.getQueryData(followedSalonsKey) || [];
    const isFollowing = previousIds.includes(salonId);
    const nextIds = isFollowing
      ? previousIds.filter((id) => id !== salonId)
      : [salonId, ...previousIds];
    queryClient.setQueryData(followedSalonsKey, nextIds);

    try {
      if (isFollowing) {
        await followApi.unfollow(salonId);
      } else {
        await followApi.follow(salonId);
        toast(`Following ${post.salon.name || "salon"}`, "success");
      }
    } catch (error) {
      queryClient.setQueryData(followedSalonsKey, previousIds);
      toast(feedErrorMessage(error), "error");
    }
  }, [queryClient, toast]);

  const sharePost = useCallback(async (post) => {
    const salonText = post.salon.name ? ` at ${post.salon.name}` : "";
    const message = [post.caption, `See this look${salonText} on ZippSalon`].filter(Boolean).join("\n\n");

    try {
      const result = await Share.share({ message });
      if (result.action === Share.sharedAction) {
        // Recording the share is only for stats, so a failure here is ignored.
        feedApi.share(post.id).catch(() => {});
      }
    } catch {
      toast("Couldn't open the share menu", "error");
    }
  }, [toast]);

  const reportPost = useCallback(async (post, reason) => {
    // Hide it right away; the user should not have to see it again.
    removePostFromFeeds(queryClient, post.id);
    try {
      await feedApi.report(post.id, reason);
      toast("Thanks for reporting. We'll review this post.", "success");
    } catch (error) {
      // The report did not go through, so bring the post back.
      queryClient.invalidateQueries({ queryKey: feedKeys.all });
      toast(feedErrorMessage(error), "error");
    }
  }, [queryClient, toast]);

  // Called by the comments sheet after adding (+1) or deleting (-1) a comment.
  const changeCommentCount = useCallback((postId, change) => {
    updatePostInFeeds(queryClient, postId, (current) => ({
      commentCount: Math.max(0, current.commentCount + change),
    }));
  }, [queryClient]);

  return { toggleLike, toggleFollow, sharePost, reportPost, changeCommentCount };
}
