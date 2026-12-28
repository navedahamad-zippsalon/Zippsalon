import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { feedService } from '@/services/feed.service'
import PostCard from '../components/PostCard'
import { Button } from '@/components/ui/button'
import type { FeedPost } from '@/types/feed'

export default function PostViewerPage() {
  const { id = '' } = useParams()
  const query = useQuery<FeedPost>({ queryKey: ['feed-post', id], queryFn: () => feedService.getPost(id), enabled: Boolean(id) })
  if (query.isLoading) return <main className="p-6 text-center">Loading post…</main>
  if (query.isError || !query.data) return <main className="p-6 text-center text-destructive">This post is no longer available.</main>
  return <main className="mx-auto max-w-3xl space-y-4 p-6"><Button asChild variant="outline"><Link to="/feed">Back to feed</Link></Button><PostCard post={query.data} /></main>
}
