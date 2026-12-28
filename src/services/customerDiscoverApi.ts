import { customerApi, type CustomerParams } from './customerApi';

export const customerDiscoverApi = {
  getPosts: (params: CustomerParams = {}) => customerApi.get('/feed/posts', params),
  getStories: (params: CustomerParams = {}) => customerApi.get('/feed/stories', params),
};
