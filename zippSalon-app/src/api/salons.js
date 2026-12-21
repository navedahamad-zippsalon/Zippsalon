import { api } from "./client";

const PAGE_SIZE = 15;

/**
 * Normalizes salon payloads across /customer/home, /customer/salons/top-rated,
 * and /customer/salons/nearby into a single UI-ready shape.
 */
export function normalizeSalon(salon) {
  if (!salon) return null;
  const distanceKm = salon.distanceKm ?? salon.distance ?? null;
  return {
    ...salon,
    id: salon.id ?? salon.salonId,
    key: salon.branchId ?? salon.id ?? salon.salonId,
    name: salon.name ?? salon.salonName,
    coverImage: salon.coverImage || salon.logo || salon.image || salon.images?.[0]?.url || null,
    logo: salon.logo || salon.coverImage || salon.image || salon.images?.[0]?.url || null,
    distanceKm,
    distanceText: salon.distanceText ?? (distanceKm != null ? `${Number(distanceKm).toFixed(1)} km` : null),
    subscriptionType: salon.subscriptionType ?? salon.premiumPlan?.name ?? null,
    reviewCount: salon.reviewCount ?? salon.reviews ?? 0,
    isOpen: salon.isOpen ?? salon.isActive ?? salon.open ?? true,
  };
}

export const salonsApi = {
  // Consolidated customer home payload
  home: async (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")
    );
    const res = await api.get("/customer/home", { params: cleanParams });
    const data = res.data?.data || {};
    return {
      ...data,
      topRatedSalons: (data.topRatedSalons || []).map(normalizeSalon),
      nearbySalons: (data.nearbySalons || []).map(normalizeSalon),
    };
  },

  // Paginated top-rated paid-plan salons
  topRated: async ({ page = 1, limit = 20, search, categoryId, category, latitude, longitude } = {}) => {
    const params = {
      page,
      limit,
      ...(search ? { search } : {}),
      ...(categoryId ? { categoryId } : category ? { category } : {}),
      ...(latitude != null && longitude != null ? { latitude, longitude } : {}),
    };
    const res = await api.get("/customer/salons/top-rated", { params });
    const payload = res.data?.data || {};
    return {
      salons: (payload.salons || []).map(normalizeSalon),
      pagination: payload.pagination || null,
    };
  },

  // One page of salons near the user. Page with `cursor` (use nextCursor from the last page).
  nearbyPage: async (coords, extra = {}) => {
    const params = {
      latitude: coords.latitude ?? coords.lat,
      longitude: coords.longitude ?? coords.lng,
      ...(extra.radius != null ? { radius: extra.radius } : {}),
      ...(extra.limit != null ? { limit: extra.limit } : {}),
      ...(extra.cursor ? { cursor: extra.cursor } : {}),
      ...(extra.search ? { search: extra.search } : {}),
      ...(extra.city ? { city: extra.city } : {}),
      ...(extra.categoryId ? { categoryId: extra.categoryId } : extra.category ? { category: extra.category } : {}),
      ...(extra.minRating != null ? { minRating: extra.minRating } : {}),
      ...(extra.isOpen !== undefined ? { isOpen: extra.isOpen } : {}),
      ...(extra.sortBy ? { sortBy: extra.sortBy } : {}),
      ...(extra.sortOrder ? { sortOrder: extra.sortOrder } : {}),
    };
    const res = await api.get("/customer/salons/nearby", { params });
    const data = res.data?.data || {};
    return {
      salons: (data.salons || []).map(normalizeSalon),
      total: data.total ?? null,
      hasMore: Boolean(data.hasMore),
      nextCursor: data.nextCursor || null,
    };
  },

  // Simple list of salons near the user (no paging). Falls back to /customer/home without GPS.
  nearby: async (coords, extra = {}) => {
    const lat = coords?.latitude ?? coords?.lat;
    const lng = coords?.longitude ?? coords?.lng;
    if (lat != null && lng != null) {
      const page = await salonsApi.nearbyPage(coords, extra);
      return page.salons;
    }

    const res = await api.get("/customer/home", {
      params: {
        ...(extra.city ? { city: extra.city } : {}),
        ...(extra.categoryId || extra.category ? { category: extra.categoryId || extra.category } : {}),
        ...(extra.limit ? { limit: extra.limit } : {}),
      },
    });
    return (res.data?.data?.nearbySalons || []).map(normalizeSalon);
  },

  // One page of search results for the Search screen. Works for all three modes.
  // Returns { items, total, nextPageParam } - nextPageParam is undefined on the last page.
  search: async (filters, pageParam) => {
    const { mode, text, categoryId, categoryName, coords, minRating, openNow, sort } = filters;
    const categoryParams = categoryId ? { categoryId } : categoryName ? { category: categoryName } : {};

    // Top rated: server pages by page number. "Open now" is not supported there, so filter on the phone.
    if (mode === "topRated") {
      const page = pageParam || 1;
      const res = await salonsApi.topRated({
        page,
        limit: PAGE_SIZE,
        search: text || undefined,
        latitude: coords?.latitude,
        longitude: coords?.longitude,
        ...categoryParams,
      });
      return {
        items: openNow ? res.salons.filter((s) => s.isOpen) : res.salons,
        total: openNow ? null : res.pagination?.total ?? null,
        nextPageParam: res.pagination?.hasNextPage ? page + 1 : undefined,
      };
    }

    // Nearby: the server does all filtering and sorting, and pages with a cursor.
    if (mode === "nearby") {
      const res = await salonsApi.nearbyPage(coords, {
        limit: PAGE_SIZE,
        cursor: pageParam,
        search: text || undefined,
        minRating,
        isOpen: openNow ? true : undefined,
        sortBy: sort,
        sortOrder: sort === "distance" ? "asc" : "desc",
        ...categoryParams,
      });
      return {
        items: res.salons,
        total: res.total,
        nextPageParam: res.hasMore ? res.nextCursor : undefined,
      };
    }

    // No location: /customer/home pages by page number. Rating and open-now are filtered on the phone.
    const page = pageParam || 1;
    const res = await api.get("/customer/home", {
      params: {
        ...(text ? { search: text } : {}),
        ...(categoryId || categoryName ? { category: categoryId || categoryName } : {}),
        page,
        limit: PAGE_SIZE,
      },
    });
    const rawList = (res.data?.data?.nearbySalons || []).map(normalizeSalon);
    let items = rawList;
    if (minRating) items = items.filter((s) => (s.rating ?? 0) >= minRating);
    if (openNow) items = items.filter((s) => s.isOpen);
    return {
      items,
      total: null,
      nextPageParam: rawList.length === PAGE_SIZE ? page + 1 : undefined,
    };
  },

  // Fetch single salon details by ID
  byId: async (id) => {
    const res = await api.get(`/customer/salons/${id}`);
    return res.data?.data;
  },

  // Fetch available booking slots for a salon
  availability: async (salonId, params) => {
    const res = await api.get(`/customer/salons/${salonId}/availability`, { params });
    return res.data?.data;
  },
};
