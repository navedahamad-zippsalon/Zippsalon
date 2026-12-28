import { customerApi, type CustomerParams } from './customerApi';

export const customerProfileApi = {
  get: () => customerApi.get('/customer/me'),
  update: (data: CustomerParams) => customerApi.patch('/customer/me', data),
  favorites: () => customerApi.get('/customer/favorites'),
  addresses: () => customerApi.get('/customer/addresses'),
  saveAddress: (data: CustomerParams) => customerApi.post('/customer/addresses', data),
  updateAddress: (addressId: string, data: CustomerParams) => customerApi.patch(`/customer/addresses/${addressId}`, data),
  deleteAddress: (addressId: string) => customerApi.delete(`/customer/addresses/${addressId}`),
  setDefaultAddress: (addressId: string) => customerApi.patch(`/customer/addresses/${addressId}/default`),
};
