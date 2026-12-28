import { Link, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, RefreshCw, X } from 'lucide-react'
import { feedService } from '@/services/feed.service'
import PostCard from '../components/PostCard'
import { Button } from '@/components/ui/button'
import type { FeedPost, FeedStory } from '@/types/feed'
import { Can } from '@/components/PermissionGuard'
import FeedFilterBar, { FeedPaginationControls } from '../components/FeedFilterBar'
import { useFeedFiltersStore } from '../feed-filters.store'
import type { FeedPage as FeedPageResult } from '@/types/feed'
import { useLanguage } from '@/i18n/useLanguage'

export default function FeedPage({ mine = false }: { mine?: boolean }) {
  const { t } = useLanguage()
  const location = useLocation()
  const [status, setStatus] = useState<'PUBLISHED' | 'DRAFT'>('PUBLISHED')
  const appliedFilters = useFeedFiltersStore((state) => state.appliedFilters)
  const [pageState, setPageState] = useState({ filters: appliedFilters, page: 1 })
  const page = pageState.filters === appliedFilters ? pageState.page : 1
  const limit = 10
  const query = useQuery<FeedPost[] | FeedPageResult<FeedPost>>({
    queryKey: mine ? ['feed-posts', mine, status] : ['admin-feed-posts', appliedFilters, page, limit],
    queryFn: ({ signal }) => mine ? feedService.getMyPosts({ status }, signal) : feedService.getAdminPosts({ ...appliedFilters, page, limit }, signal),
    retry: false,
  })
  const posts = mine ? query.data as FeedPost[] | undefined : (query.data as FeedPageResult<FeedPost> | undefined)?.items
  const pagination = mine ? undefined : (query.data as FeedPageResult<FeedPost> | undefined)?.pagination
  const storiesQuery = useQuery<FeedStory[]>({ queryKey: ['feed-stories'], queryFn: () => feedService.getStories() })
  const [storyId, setStoryId] = useState<string | null>(null)
  const stories = (storiesQuery.data || []).filter(story => !story.expiresAt || new Date(story.expiresAt).getTime() > storiesQuery.dataUpdatedAt)
  const story = stories.find(item => item.id === storyId)
  useEffect(() => {
    if (storyId && story) void feedService.viewStory(storyId)
  }, [storyId, story])
  return <main className="mx-auto max-w-5xl space-y-5 p-6"><header className="flex items-center justify-between"><div><h1 className="text-2xl font-bold">{mine ? t('modules.feed.my_posts') : t('modules.feed.title')}</h1><p className="text-sm text-muted-foreground">{mine ? t('modules.feed.my_posts_description') : t('modules.feed.community_description')}</p></div><Can permission="feed.create"><Button asChild><Link to="/feed/posts/create"><Plus />{t('modules.feed.create_post_button')}</Link></Button></Can></header>
    <nav className="flex flex-wrap items-center gap-2 border-b pb-2 text-sm"><Link className={location.pathname === '/feed' ? 'font-semibold text-primary' : 'text-muted-foreground'} to="/feed">{t('modules.feed.all_posts')}</Link><Link className={mine ? 'font-semibold text-primary' : 'text-muted-foreground'} to="/feed/posts/my">{t('modules.feed.my_posts')}</Link><Link className="text-muted-foreground" to="/feed/stories">{t('modules.feed.stories')}</Link>{mine && <><button className={status === 'PUBLISHED' ? 'rounded bg-primary px-3 py-1 text-primary-foreground' : 'rounded border px-3 py-1'} onClick={() => setStatus('PUBLISHED')}>{t('modules.feed.active')}</button><button className={status === 'DRAFT' ? 'rounded bg-primary px-3 py-1 text-primary-foreground' : 'rounded border px-3 py-1'} onClick={() => setStatus('DRAFT')}>{t('modules.feed.pending')}</button></>}</nav>
    {!mine && <FeedFilterBar />}
    {!mine && <section className="flex gap-3 overflow-x-auto pb-1">{stories.map(item => <button key={item.id} onClick={() => setStoryId(item.id)} className="relative h-24 w-20 shrink-0 overflow-hidden rounded-xl border-2 border-primary">{item.media[0]?.type === 'VIDEO' ? <video src={item.media[0]?.url} className="h-full w-full object-cover" /> : <img src={item.media[0]?.url} alt="" className="h-full w-full object-cover" />}<span className="absolute bottom-0 w-full truncate bg-black/60 px-1 text-xs text-white">{item.author.name}</span></button>)}<Button asChild variant="outline" className="h-24 shrink-0"><Link to="/feed/stories"><Plus />{t('modules.feed.story_button')}</Link></Button></section>}
    {query.isFetching && <p role="status" className="py-3 text-center text-sm text-muted-foreground">{t('modules.feed.loading_posts')}</p>}{query.isError && <div className="py-12 text-center"><p className="text-destructive">{(query.error as { response?: { status?: number } })?.response?.status === 403 ? t('modules.feed.permission_error') : t('modules.feed.load_error')}</p><Button variant="outline" onClick={() => query.refetch()}><RefreshCw />{t('modules.feed.retry')}</Button></div>}{!query.isLoading && !query.isError && !posts?.length && <div className="rounded-lg border border-dashed p-12 text-center text-muted-foreground"><p>{mine ? t('modules.feed.no_my_posts') : t('modules.feed.no_filtered_posts')}</p>{!mine && <Button variant="outline" className="mt-3" onClick={() => useFeedFiltersStore.getState().clearFilters()}>{t('modules.feed.clear_filters')}</Button>}</div>}<div className="grid gap-5 md:grid-cols-2">{posts?.map(post => <PostCard key={post.id} post={post} adminManagement={!mine} />)}</div>
    {pagination && <FeedPaginationControls pagination={pagination} onPageChange={(nextPage) => setPageState({ filters: appliedFilters, page: nextPage })} />}
    {story && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6" onClick={() => setStoryId(null)}><div className="relative max-w-lg" onClick={e => e.stopPropagation()}><Button variant="ghost" className="absolute right-2 top-2 text-white" onClick={() => setStoryId(null)}><X /></Button>{story.media[0]?.type === 'VIDEO' ? <video src={story.media[0]?.url} controls autoPlay className="max-h-[80vh] rounded" /> : <img src={story.media[0]?.url} alt={story.caption || ''} className="max-h-[80vh] rounded" />}<p className="bg-black/70 p-3 text-white">{story.caption}</p></div></div>}
  </main>
}
