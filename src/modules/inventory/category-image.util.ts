import { env } from '../../config/env';

export const resolveCategoryImageUrl = (imageUrl?: string | null): string | null => {
  if (!imageUrl?.trim()) return null;

  try {
    const baseUrl = (env.APP_BASE_URL ?? env.APP_PUBLIC_URL).replace(/\/+$/, '');
    const resolvedUrl = new URL(imageUrl.trim(), `${baseUrl}/`);
    if (resolvedUrl.protocol !== 'http:' && resolvedUrl.protocol !== 'https:') return null;
    return resolvedUrl.toString();
  } catch {
    return null;
  }
};
