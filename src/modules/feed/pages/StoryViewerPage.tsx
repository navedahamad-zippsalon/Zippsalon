import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { feedService } from '@/services/feed.service'
import { Button } from '@/components/ui/button'

export default function StoryViewerPage() {
  const { id = '' } = useParams()
  const query = useQuery({ queryKey: ['feed-story', id], queryFn: () => feedService.getStory(id), enabled: Boolean(id) })
  if (query.isLoading) return <main className="p-6 text-center">Loading story…</main>
  if (query.isError || !query.data) return <main className="p-6 text-center text-destructive">This story has expired or is no longer available.</main>
  const item = query.data; const media = item.media[0]
  return <main className="mx-auto max-w-lg space-y-4 p-6"><Button asChild variant="outline"><Link to="/feed/stories">Back to stories</Link></Button><div className="overflow-hidden rounded-xl bg-black">{media?.type === 'VIDEO' ? <video src={media.url} controls autoPlay className="max-h-[75vh] w-full" /> : <img src={media?.url} alt={item.caption || ''} className="max-h-[75vh] w-full object-contain" />}<p className="p-4 text-white">{item.caption}</p></div></main>
}
