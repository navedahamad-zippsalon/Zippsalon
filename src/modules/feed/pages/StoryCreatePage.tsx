import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { feedService } from '@/services/feed.service'
import type { FeedMedia } from '@/types/feed'
import MediaPicker from '../components/MediaPicker'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import FeedLocationFields from '../components/FeedLocationFields'
import { useBranchAccess } from '@/components/PermissionGuard'
export default function StoryCreatePage() {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const navigate = useNavigate(); const client = useQueryClient(); const [caption, setCaption] = useState(''); const [media, setMedia] = useState<FeedMedia[]>([]); const [salonId, setSalonId] = useState(''); const [branchId, setBranchId] = useState('')
  const mutation = useMutation({ mutationFn: () => feedService.createStory({ caption, media, salonId, ...(hasBranchAccess && branchId ? { branchId } : {}) }), onSuccess: async () => { await client.invalidateQueries({ queryKey: ['feed-stories'], refetchType: 'all' }); client.invalidateQueries({ queryKey: ['feed'] }); toast.success('Story published'); navigate('/feed/stories') }, onError: (error: any) => toast.error(error.response?.data?.message || 'Could not publish story') })
  return <main className="mx-auto max-w-2xl p-6"><Card><CardHeader><CardTitle>Create Story</CardTitle></CardHeader><CardContent className="space-y-5"><MediaPicker value={media} onChange={setMedia} multiple={false} /><Input maxLength={2200} value={caption} onChange={e => setCaption(e.target.value)} placeholder="Add a caption (optional)" /><p className="text-right text-xs text-muted-foreground">{caption.length}/2200</p><FeedLocationFields salonId={salonId} branchId={branchId} onSalonChange={setSalonId} onBranchChange={setBranchId} /><Button className="w-full" disabled={!media.length || !salonId || mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? 'Publishing…' : 'Publish Story'}</Button>{mutation.isError && <p className="text-sm text-destructive">Could not publish story.</p>}</CardContent></Card></main>
}
