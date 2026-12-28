import { useState } from 'react'
import { X, Upload } from 'lucide-react'
import { feedService } from '@/services/feed.service'
import type { FeedMedia } from '@/types/feed'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'

export default function MediaPicker({ value, onChange, multiple = true }: { value: FeedMedia[]; onChange: (media: FeedMedia[]) => void; multiple?: boolean }) {
  const [uploading, setUploading] = useState(false)
  const select = async (files: FileList | null) => {
    if (!files?.length) return
    const selected = Array.from(files)
    const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.webm', '.mov']
    const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']
    const hasAllowedFormat = (file: File) => {
      const extension = `.${file.name.split('.').pop()?.toLowerCase() || ''}`
      return allowedMimeTypes.includes(file.type) || allowedExtensions.includes(extension)
    }
    if (selected.some(file => !hasAllowedFormat(file))) { toast.error('Supported media: JPG, PNG, WEBP, MP4, WEBM, MOV'); return }
    if (selected.some(file => file.type.startsWith('image/') && file.size > 10 * 1024 * 1024)) { toast.error('Each image must be smaller than 10 MB'); return }
    if (selected.some(file => file.type.startsWith('video/')) && (selected.length > 1 || value.length > 0)) { toast.error('A video cannot be combined with other media'); return }
    if (!selected.some(file => file.type.startsWith('video/')) && value.some(item => item.type === 'VIDEO')) { toast.error('A video cannot be combined with images'); return }
    setUploading(true)
    try {
      const uploaded = await Promise.all(selected.map(async file => {
        const result = await feedService.uploadMedia(file)
        return { ...result, name: file.name }
      }))
      onChange(multiple ? [...value, ...uploaded] : uploaded.slice(0, 1))
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Media upload failed')
    } finally { setUploading(false) }
  }
  return <div className="space-y-3">
    <label className="flex min-h-24 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed p-4 text-sm text-muted-foreground hover:bg-muted/40">
      <Upload className="mr-2 h-4 w-4" /> {uploading ? 'Uploading…' : 'Add photos or videos'}
      <input className="hidden" type="file" accept=".jpg,.jpeg,.png,.webp,.mp4,.webm,.mov" multiple={multiple} onChange={e => { void select(e.target.files); e.currentTarget.value = '' }} />
    </label>
    {value.length > 0 && <div className="grid grid-cols-3 gap-2">{value.map((item, index) => <div className="relative" key={`${item.url}-${index}`}>
      {item.type === 'VIDEO' ? <video src={item.url} controls className="h-24 w-full rounded object-cover" /> : <img src={item.url} alt={item.name || 'Upload preview'} className="h-24 w-full rounded object-cover" />}
      <Button type="button" size="icon" variant="destructive" className="absolute right-1 top-1 h-6 w-6" onClick={() => onChange(value.filter((_, i) => i !== index))}><X /></Button>
    </div>)}</div>}
  </div>
}
