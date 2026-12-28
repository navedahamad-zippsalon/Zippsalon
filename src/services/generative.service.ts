import apiClient from '@/lib/api-client'

export interface ImageGenerationResponse {
  image?: string
  imageUrl?: string
  url?: string
  data?: { image?: string; imageUrl?: string; url?: string }
}

const resolveImageUrl = (value: string) => {
  if (/^(data:|https?:\/\/)/i.test(value)) return value
  const baseUrl = String(apiClient.defaults.baseURL || window.location.origin)
  const origin = new URL(baseUrl, window.location.origin).origin
  return new URL(value, origin).toString()
}

export const generativeService = {
  generateImage: async (prompt: string): Promise<string> => {
    const trimmedPrompt = prompt.trim()
    if (!trimmedPrompt) throw new Error('An image prompt is required.')
    const response = await apiClient.post<ImageGenerationResponse | { data: ImageGenerationResponse }>('/generate/image', { prompt: trimmedPrompt })
    const body = response.data
    const payload: ImageGenerationResponse = 'data' in body && body.data && typeof body.data === 'object' ? body.data : body
    const image = payload.image || payload.imageUrl || payload.url
    if (!image) throw new Error('Image generation returned no image.')
    return resolveImageUrl(image)
  },
}
