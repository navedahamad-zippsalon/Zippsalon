import { useState, useCallback } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Upload, X, Loader2, Image as ImageIcon, Check, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { compressImage, validateImageFile, formatFileSize, type CompressedImage } from '@/lib/image-compress'
import { inventoryService } from '@/services/inventory.service'
import { cn } from '@/lib/utils'

interface ProductImage {
  id?: string
  url: string
  altText?: string
  sortOrder?: number
  isPrimary?: boolean
}

interface ProductImageManagerProps {
  productId?: string
  images?: ProductImage[]
  onImagesChange?: (images: ProductImage[]) => void
  onUploadComplete?: (uploadedImages: Array<{ url: string; filename: string; compressionStats: { originalSize: number; compressedSize: number; compressionRatio: string } }>) => void
  disabled?: boolean
}

export function ProductImageManager({
  productId,
  images = [],
  onImagesChange,
  onUploadComplete,
  disabled = false,
}: ProductImageManagerProps) {
  const imageKey = (image: ProductImage) => image.id || image.url
  const [dragActive, setDragActive] = useState(false)
  const [uploadingFiles, setUploadingFiles] = useState<Array<{ file: File; compressed?: CompressedImage; error?: string }>>([])
  const [editingImageId, setEditingImageId] = useState<string | null>(null)
  const [altTextInput, setAltTextInput] = useState('')

  const uploadMutation = useMutation({
    mutationFn: async (files: File[]) => {
      const compressed: CompressedImage[] = []
      for (const file of files) {
        try {
          const result = await compressImage(file)
          compressed.push(result)
        } catch (error) {
          console.error('Compression error:', error)
          throw new Error(`Failed to compress ${file.name}`, { cause: error })
        }
      }

      const filesWithBlobs = compressed.map((c) => {
        const file = new File([c.blob], `${Date.now()}-${Math.random().toString(36).substr(2, 9)}.webp`, {
          type: c.mimeType,
        })
        return file
      })

      return await inventoryService.uploadProductImages(filesWithBlobs)
    },
    onSuccess: (data) => {
      toast.success('Images uploaded and compressed successfully!')
      onUploadComplete?.(data.images)
      setUploadingFiles([])
    },
    onError: (error) => {
      toast.error(`Upload failed: ${error instanceof Error ? error.message : 'Unknown error'}`)
      setUploadingFiles([])
    },
  })

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true)
    } else if (e.type === 'dragleave') {
      setDragActive(false)
    }
  }, [])

  const handleFiles = useCallback((files: File[]) => {
    const maxImages = 8
    const remainingSlots = maxImages - (uploadingFiles.length + images.length)

    if (files.length > remainingSlots) {
      toast.error(`Can only upload ${remainingSlots} more image(s). Maximum is ${maxImages} images per product.`)
      return
    }

    setUploadingFiles((prev) => [...prev, ...files.map((file) => ({ file }))])
    uploadMutation.mutate(files)
  }, [images.length, uploadingFiles.length, uploadMutation])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)

    const files = Array.from(e.dataTransfer.files).filter((file) => {
      const validation = validateImageFile(file)
      if (!validation.valid) {
        toast.error(`${file.name}: ${validation.error}`)
        return false
      }
      return true
    })

    if (files.length > 0) {
      handleFiles(files)
    }
  }, [handleFiles])

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter((file) => {
      const validation = validateImageFile(file)
      if (!validation.valid) {
        toast.error(`${file.name}: ${validation.error}`)
        return false
      }
      return true
    })

    if (files.length > 0) {
      handleFiles(files)
    }
  }

  const removeImage = (imageId: string) => {
    if (productId) {
      // API call to remove image
      inventoryService.deleteProductImage(productId, imageId)
        .then(() => {
          toast.success('Image removed successfully')
          onImagesChange?.(images.filter((img) => imageKey(img) !== imageId))
        })
        .catch((error) => {
          toast.error(`Failed to remove image: ${error instanceof Error ? error.message : 'Unknown error'}`)
        })
    } else {
      onImagesChange?.(images.filter((img) => imageKey(img) !== imageId))
    }
  }

  const updateImageAltText = (imageId: string, altText: string) => {
    const updatedImages = images.map((img) =>
      imageKey(img) === imageId ? { ...img, altText } : img
    )
    onImagesChange?.(updatedImages)
  }

  const setPrimaryImage = (imageId: string) => {
    const updatedImages = images.map((img) =>
      imageKey(img) === imageId ? { ...img, isPrimary: true } : { ...img, isPrimary: false }
    )
    onImagesChange?.(updatedImages)
  }

  // TODO: Implement image sorting functionality
  // const sortImages = (direction: 'up' | 'down', imageId: string) => {
  //   const currentIndex = images.findIndex((img) => img.id === imageId)
  //   if ((direction === 'up' && currentIndex === 0) || (direction === 'down' && currentIndex === images.length - 1)) {
  //     return
  //   }

  //   const newIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1
  //   const newImages = [...images]
  //   ;[newImages[currentIndex], newImages[newIndex]] = [newImages[newIndex], newImages[currentIndex]]

  //   newImages.forEach((img, index) => {
  //     img.sortOrder = index
  //   })

  //   onImagesChange?.(newImages)
  // }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label className="text-base font-semibold">Product Images</Label>
        <p className="text-sm text-gray-500">Upload high-quality images (max 8, 10MB each). Images will be automatically compressed.</p>
      </div>

      {/* Upload Area */}
      <div
        className={cn(
          'relative rounded-lg border-2 border-dashed p-8 text-center transition-colors',
          dragActive ? 'border-primary bg-primary/5' : 'border-border bg-muted/30',
          disabled || uploadMutation.isPending ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
        )}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
      >
        <input
          type="file"
          multiple
          accept="image/*"
          onChange={handleFileInput}
          disabled={disabled || uploadMutation.isPending}
          className="absolute inset-0 cursor-pointer opacity-0"
        />

        <div className="flex flex-col items-center gap-2">
          {uploadMutation.isPending ? (
            <>
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm font-medium text-gray-700">Compressing and uploading images...</p>
            </>
          ) : (
            <>
              <Upload className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium text-gray-700">Drag and drop images here, or click to select</p>
              <p className="text-xs text-gray-500">Supported formats: JPEG, PNG, GIF, WebP</p>
            </>
          )}
        </div>
      </div>

      {/* Compression Progress */}
      {uploadingFiles.length > 0 && (
        <div className="space-y-2 bg-blue-50 rounded-lg p-4 border border-blue-200">
          <p className="text-sm font-medium text-blue-900">Compression Progress</p>
          <div className="space-y-1">
            {uploadingFiles.map((item, idx) => (
              <div key={idx} className="flex items-center justify-between text-xs">
                <span className="text-gray-700">{item.file.name}</span>
                <div className="flex items-center gap-2">
                  <span className="text-gray-500">{formatFileSize(item.file.size)}</span>
                  {item.compressed ? (
                    <Check className="h-4 w-4 text-green-600" />
                  ) : item.error ? (
                    <AlertCircle className="h-4 w-4 text-red-600" />
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Existing Images */}
      {images.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-medium">Uploaded Images ({images.length}/8)</Label>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {images.map((image, idx) => (
              <div key={imageKey(image)} className="relative group">
                {/* Image Container */}
                <div className="relative aspect-square overflow-hidden rounded-lg bg-gray-100 border-2 border-gray-200">
                  <img src={image.url} alt={image.altText || `Product image ${idx + 1}`} className="h-full w-full object-cover" />

                  {/* Primary Badge */}
                  {image.isPrimary && (
                    <div className="absolute top-1 right-1 bg-blue-500 text-white px-2 py-1 rounded text-xs font-medium">
                      Primary
                    </div>
                  )}

                  {/* Overlay Actions */}
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/50 transition-colors flex items-center justify-center gap-2">
                    {!image.isPrimary && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="bg-white/90 hover:bg-white"
                        onClick={() => setPrimaryImage(imageKey(image))}
                        disabled={disabled || uploadMutation.isPending}
                      >
                        Make Primary
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="destructive"
                      className="bg-red-600 hover:bg-red-700"
                      onClick={() => removeImage(imageKey(image))}
                      aria-label={`Remove product image ${idx + 1}`}
                      disabled={disabled || uploadMutation.isPending}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Image Info */}
                <div className="mt-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-gray-700">#{idx + 1}</span>
                    <Badge variant="outline" className="text-xs">
                      Order: {image.sortOrder}
                    </Badge>
                  </div>

                  {/* Edit Alt Text */}
                  {editingImageId === imageKey(image) ? (
                    <div className="flex gap-1">
                      <Input
                        value={altTextInput}
                        onChange={(e) => setAltTextInput(e.target.value)}
                        placeholder="Alt text..."
                        className="text-xs h-8"
                        disabled={disabled || uploadMutation.isPending}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          updateImageAltText(imageKey(image), altTextInput)
                          setEditingImageId(null)
                        }}
                        disabled={disabled || uploadMutation.isPending}
                      >
                        Save
                      </Button>
                    </div>
                  ) : (
                    <p
                      onClick={() => {
                        setEditingImageId(imageKey(image))
                        setAltTextInput(image.altText || '')
                      }}
                      className="text-xs text-gray-600 cursor-pointer hover:text-blue-600 truncate"
                    >
                      {image.altText ? image.altText : 'Click to add alt text'}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty State */}
      {images.length === 0 && uploadingFiles.length === 0 && (
        <div className="text-center py-8 text-gray-500">
          <ImageIcon className="h-12 w-12 mx-auto mb-2 opacity-50" />
          <p className="text-sm">No images uploaded yet</p>
        </div>
      )}
    </div>
  )
}
