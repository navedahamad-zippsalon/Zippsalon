import { api } from "./client";

export const stylesApi = {
  // Trending or discover styles for the home screen strip
  trending: async () => {
    const res = await api.get("/styles/trending");
    return res.data;
  },

  // Get style by ID
  byId: async (id) => {
    const res = await api.get(`/styles/${id}`);
    return res.data;
  },
};

