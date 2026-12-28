import { customerApi } from './customerApi';

export const customerFeedApi = {
  like: (postId: string) => customerApi.post(`/feed/posts/${postId}/like`),
  unlike: (postId: string) => customerApi.delete(`/feed/posts/${postId}/like`),
  comments: (postId: string) => customerApi.get(`/feed/posts/${postId}/comments`),
  addComment: (postId: string, message: string) => customerApi.post(`/feed/posts/${postId}/comments`, { message }),
  updateComment: (commentId: string, message: string) => customerApi.put(`/feed/comments/${commentId}`, { message }),
  deleteComment: (commentId: string) => customerApi.delete(`/feed/comments/${commentId}`),
  share: (postId: string, platform: string) => customerApi.post(`/feed/posts/${postId}/share`, { platform }),
};
