import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { feedService } from '@/services/feed.service'
import type { FeedMedia } from '@/types/feed'
import MediaPicker from '../components/MediaPicker'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import FeedLocationFields from '../components/FeedLocationFields'
import { toast } from 'sonner'
import { useLanguage } from '@/i18n/useLanguage'
import { useBranchAccess } from '@/components/PermissionGuard'

export default function PostCreatePage() {
  const { t } = useLanguage()
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const navigate = useNavigate(); const client = useQueryClient(); const [caption, setCaption] = useState(''); const [media, setMedia] = useState<FeedMedia[]>([]); const [salonId, setSalonId] = useState(''); const [branchId, setBranchId] = useState(''); const [status, setStatus] = useState<'PUBLISHED' | 'DRAFT'>('PUBLISHED')
  const mutation = useMutation({ mutationFn: () => feedService.createPost({ caption, media, salonId, ...(hasBranchAccess && branchId ? { branchId } : {}), status }), onSuccess: () => { client.invalidateQueries({ queryKey: ['feed-posts'] }); client.invalidateQueries({ queryKey: ['feed'] }); toast.success(status === 'DRAFT' ? t('modules.feed.post_saved_pending') : t('modules.feed.post_published')); navigate('/feed/posts/my') }, onError: () => toast.error(t('modules.feed.save_error')) })
  return <main className="mx-auto max-w-2xl p-6"><Card><CardHeader><CardTitle>{t('modules.feed.create_title')}</CardTitle></CardHeader><CardContent className="space-y-5"><MediaPicker value={media} onChange={setMedia} /><Textarea maxLength={2200} value={caption} onChange={e => setCaption(e.target.value)} placeholder={t('modules.feed.share_prompt')} rows={5} /><p className="text-right text-xs text-muted-foreground">{caption.length}/2200</p><FeedLocationFields salonId={salonId} branchId={branchId} onSalonChange={setSalonId} onBranchChange={setBranchId} /><select className="h-10 w-full rounded-md border bg-background px-3" value={status} onChange={e => setStatus(e.target.value as 'PUBLISHED' | 'DRAFT')}><option value="PUBLISHED">{t('modules.feed.publish_now')}</option><option value="DRAFT">{t('modules.feed.save_for_review')}</option></select><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => navigate(-1)}>{t('modules.feed.cancel')}</Button><Button disabled={!media.length || !salonId || mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? t('modules.feed.saving') : status === 'DRAFT' ? t('modules.feed.save_pending') : t('modules.feed.publish_post')}</Button></div>{mutation.isError && <p className="text-sm text-destructive">{t('modules.feed.save_error')}</p>}</CardContent></Card></main>
}
