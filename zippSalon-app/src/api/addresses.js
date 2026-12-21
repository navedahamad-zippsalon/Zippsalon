import { api } from "./client";

export const addressApi = {
  list: async () => {
    const res = await api.get("/customer/addresses");
    return Array.isArray(res.data?.data) ? res.data.data : [];
  },

  create: async (payload) => {
    const res = await api.post("/customer/addresses", payload);
    return res.data?.data;
  },

  update: async (id, payload) => {
    const res = await api.put(`/customer/addresses/${id}`, payload);
    return res.data?.data;
  },

  remove: async (id) => {
    const res = await api.delete(`/customer/addresses/${id}`);
    return res.data?.data;
  },

  setDefault: async (id) => {
    const res = await api.patch(`/customer/addresses/${id}/default`);
    return res.data?.data;
  },
};
