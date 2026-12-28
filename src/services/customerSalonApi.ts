import { customerApi, type CustomerParams } from './customerApi';

export const customerSalonApi = {
  list: (params: CustomerParams = {}) => customerApi.get('/customer/salons', params),
  get: (salonId: string) => customerApi.get(`/customer/salons/${salonId}`),
  getServices: (salonId: string, params: CustomerParams = {}) => customerApi.get(`/customer/salons/${salonId}/services`, params),
  getStaff: (salonId: string, params: CustomerParams = {}) => customerApi.get(`/customer/salons/${salonId}/staff`, params),
  getReviews: (salonId: string, params: CustomerParams = {}) => customerApi.get(`/customer/salons/${salonId}/reviews`, params),
  getGallery: (salonId: string) => customerApi.get(`/customer/salons/${salonId}/gallery`),
  addFavorite: (salonId: string) => customerApi.post(`/customer/favorites/${salonId}`),
  removeFavorite: (salonId: string) => customerApi.delete(`/customer/favorites/${salonId}`),
};
