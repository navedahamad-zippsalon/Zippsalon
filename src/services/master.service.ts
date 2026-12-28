import apiClient from '@/lib/api-client';

export const masterService = {
  getCountries: async () => {
    const res = await apiClient.get('/master/countries');
    return res.data.data;
  },
  getStates: async (countryId: string) => {
    const res = await apiClient.get(`/master/countries/${countryId}/states`);
    return res.data.data;
  },
  getCities: async (countryId: string, stateId: string) => {
    const res = await apiClient.get(`/master/states/${stateId}/cities?countryId=${countryId}`);
    return res.data.data;
  }
};
