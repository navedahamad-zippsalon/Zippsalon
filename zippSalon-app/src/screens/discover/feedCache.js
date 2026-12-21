import { feedKeys } from "./useFeed";

// The feed tabs keep their posts in the React Query cache in two shapes:
//   For You            -> { pages: [{ posts: [...] }, ...] }   (infinite scroll)
//   Following, Nearby  -> [...posts]
// These helpers change a post in every tab at once, whatever the shape.

function mapPosts(data, changePosts) {
  if (!data) return data;
  if (Array.isArray(data)) return changePosts(data);
  if (Array.isArray(data.pages)) {
    return {
      ...data,
      pages: data.pages.map((page) => ({ ...page, posts: changePosts(page.posts) })),
    };
  }
  return data;
}

// Updates one post everywhere. `changes` is a function: (post) => ({ ...fields to change })
export function updatePostInFeeds(queryClient, postId, changes) {
  queryClient.setQueriesData({ queryKey: feedKeys.all }, (data) =>
    mapPosts(data, (posts) =>
      posts.map((post) => (post.id === postId ? { ...post, ...changes(post) } : post))
    )
  );
}

// Removes one post from every tab (used after reporting it).
export function removePostFromFeeds(queryClient, postId) {
  queryClient.setQueriesData({ queryKey: feedKeys.all }, (data) =>
    mapPosts(data, (posts) => posts.filter((post) => post.id !== postId))
  );
}
