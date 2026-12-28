import { useQuery } from '@tanstack/react-query'
import { feedService } from '@/services/feed.service'
import PostCard from '../components/PostCard'
import type { FeedPost } from '@/types/feed'
export default function ModerationPage() {
  const query = useQuery<FeedPost[]>({ queryKey: ['feed-moderation'], queryFn: () => feedService.getModeration({ status: 'PENDING' }) })
  return <main className="mx-auto max-w-3xl space-y-5 p-6"><h1 className="text-2xl font-bold">Feed moderation</h1>{query.isLoading && <p>Loading moderation queue…</p>}{query.isError && <p className="text-destructive">Unable to load moderation queue.</p>}{!query.isLoading && !query.data?.length && <p className="rounded border border-dashed p-12 text-center text-muted-foreground">The moderation queue is empty.</p>}<div className="space-y-4">{query.data?.map(post => <PostCard key={post.id} post={post} />)}</div></main>
}
