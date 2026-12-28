import { customerApi, type CustomerParams } from './customerApi';

export const customerHomeApi = {
  getHome: (params: CustomerParams = {}) => customerApi.get('/customer/home', params),
  getAdvertisements: (params: CustomerParams = {}) => customerApi.get('/customer/advertisements', params),
  getNearbySalons: (params: CustomerParams = {}) => customerApi.get('/customer/salons/nearby', params),
};
