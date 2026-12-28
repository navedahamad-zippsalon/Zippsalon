import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { feedService } from '@/services/feed.service'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { useLanguage } from '@/i18n/useLanguage'

export default function PostEditPage() {
  const { t } = useLanguage()
  const { id = '' } = useParams(); const navigate = useNavigate(); const query = useQuery({ queryKey: ['feed-post', id], queryFn: () => feedService.getPost(id), enabled: Boolean(id) })
  const [caption, setCaption] = useState('')
  useEffect(() => { if (query.data) setCaption(query.data.caption || '') }, [query.data])
  const mutation = useMutation({ mutationFn: () => feedService.updatePost(id, { caption }), onSuccess: () => { toast.success(t('modules.feed.post_updated')); navigate('/feed/posts/my') }, onError: () => toast.error(t('modules.feed.update_error')) })
  if (query.isLoading) return <main className="p-6 text-center">{t('modules.feed.post_loading')}</main>
  if (query.isError || !query.data) return <main className="p-6 text-center text-destructive">{t('modules.feed.post_not_found')}</main>
  return <main className="mx-auto max-w-2xl p-6"><Card><CardHeader><CardTitle>{t('modules.feed.edit_title')}</CardTitle></CardHeader><CardContent className="space-y-4"><Textarea value={caption} maxLength={2200} onChange={e => setCaption(e.target.value)} /><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => navigate(-1)}>{t('modules.feed.cancel')}</Button><Button disabled={!caption.trim() || mutation.isPending} onClick={() => mutation.mutate()}>{t('modules.feed.save_changes')}</Button></div></CardContent></Card></main>
}
