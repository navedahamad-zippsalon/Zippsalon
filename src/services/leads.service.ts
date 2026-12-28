import apiClient from '@/lib/api-client';

export const leadsService = {
    getAllLeads: async (params: {
        page?: number;
        limit?: number;
        search?: string;
        sortBy?: string;
        sortOrder?: string;
    }) => {
        const res = await apiClient.get('/leads', {
            params,
        });
        return res.data;
    },

    updateLeadStatus: async (id: string, status: string) => {
        const res = await apiClient.patch(`/leads/${id}/status`, { status });
        return res.data;
    }
};
