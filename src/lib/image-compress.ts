/**
 * Image Compression Utility
 * Smart quality detection and automatic compression to WebP format
 */

export interface CompressionStats {
  originalSize: number;
  compressedSize: number;
  compressionRatio: string;
}

export interface CompressedImage {
  blob: Blob;
  stats: CompressionStats;
  mimeType: string;
}

/**
 * Detect image quality based on bytes-per-pixel ratio
 */
function detectImageQuality(width: number, height: number, fileSize: number): number {
  const totalPixels = width * height;
  const bytesPerPixel = fileSize / totalPixels;

  // High quality: >3 bytes per pixel -> compress at 70%
  if (bytesPerPixel > 3) return 70;
  
  // Medium quality: 1.5-3 bytes per pixel -> compress at 80%
  if (bytesPerPixel >= 1.5) return 80;
  
  // Low quality: <1.5 bytes per pixel -> compress gently at 85%
  return 85;
}

/**
 * Get image dimensions from blob
 */
function getImageDimensions(blob: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.width, height: img.height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image'));
    };
    img.src = url;
  });
}

/**
 * Resize image to max 2000x2000px while maintaining aspect ratio
 */
function resizeImage(canvas: HTMLCanvasElement, maxWidth: number = 2000, maxHeight: number = 2000): void {
  const width = canvas.width;
  const height = canvas.height;

  let newWidth = width;
  let newHeight = height;

  if (width > maxWidth) {
    newHeight = Math.round((height * maxWidth) / width);
    newWidth = maxWidth;
  }

  if (newHeight > maxHeight) {
    newWidth = Math.round((newWidth * maxHeight) / newHeight);
    newHeight = maxHeight;
  }

  if (newWidth !== width || newHeight !== height) {
    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = newWidth;
    tmpCanvas.height = newHeight;
    const ctx = tmpCanvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(canvas, 0, 0, newWidth, newHeight);
      canvas.width = newWidth;
      canvas.height = newHeight;
      const destCtx = canvas.getContext('2d');
      if (destCtx) {
        destCtx.drawImage(tmpCanvas, 0, 0);
      }
    }
  }
}

/**
 * Main image compression function
 * Converts to WebP, resizes, and applies quality based on detection
 */
export async function compressImage(blob: Blob): Promise<CompressedImage> {
  const originalSize = blob.size;

  // Get image dimensions
  const { width, height } = await getImageDimensions(blob);

  // Detect quality level
  const quality = detectImageQuality(width, height, originalSize);

  // Convert blob to canvas
  const url = URL.createObjectURL(blob);
  const img = new Image();

  return new Promise((resolve, reject) => {
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;

        // Resize if needed
        resizeImage(canvas, 2000, 2000);

        // Draw image
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Failed to get canvas context');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        // Convert to WebP
        canvas.toBlob(
          (compressedBlob) => {
            URL.revokeObjectURL(url);
            if (!compressedBlob) {
              reject(new Error('Failed to compress image'));
              return;
            }

            const compressedSize = compressedBlob.size;
            const compressionRatio = Math.round(((1 - compressedSize / originalSize) * 100));

            resolve({
              blob: compressedBlob,
              stats: {
                originalSize,
                compressedSize,
                compressionRatio: `${compressionRatio}%`,
              },
              mimeType: 'image/webp',
            });
          },
          'image/webp',
          quality / 100
        );
      } catch (error) {
        URL.revokeObjectURL(url);
        reject(error);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image'));
    };

    img.src = url;
  });
}

/**
 * Compress multiple images in parallel
 */
export async function compressImages(blobs: Blob[]): Promise<CompressedImage[]> {
  return Promise.all(blobs.map((blob) => compressImage(blob)));
}

/**
 * Format bytes to human-readable size
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Validate image file
 */
export function validateImageFile(file: File): { valid: boolean; error?: string } {
  const maxSize = 10 * 1024 * 1024; // 10MB
  const validTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

  if (!validTypes.includes(file.type)) {
    return { valid: false, error: 'Only image files (JPEG, PNG, GIF, WebP) are allowed' };
  }

  if (file.size > maxSize) {
    return { valid: false, error: `File size must be less than ${formatFileSize(maxSize)}` };
  }

  return { valid: true };
}
