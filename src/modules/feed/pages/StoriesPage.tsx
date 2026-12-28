import { Link } from "react-router-dom";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MoreHorizontal, Pencil, Plus, Share2, Trash2, X } from "lucide-react";
import { feedService } from "@/services/feed.service";
import { Button } from "@/components/ui/button";
import type { FeedStory } from "@/types/feed";
import { useAuthStore } from "@/store/useAuthStore";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  DeleteDialog,
  ShareDialog,
  StoryEditorDialog,
} from "../components/FeedDialogs";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import FeedFilterBar, {
  FeedPaginationControls,
} from "../components/FeedFilterBar";
import { useFeedFiltersStore } from "../feed-filters.store";
import { useBranchAccess } from "@/components/PermissionGuard";
import type { FeedPage as FeedPageResult } from "@/types/feed";
import { Can, usePermissionContext } from "@/components/PermissionGuard";

function StoryCard({
  item,
  onSelect,
  adminManagement = false,
  hasBranchAccess,
}: {
  item: FeedStory;
  onSelect: (id: string) => void;
  adminManagement?: boolean;
  hasBranchAccess: boolean;
}) {
  const user = useAuthStore((state) => state.user);
  const { hasPermission } = usePermissionContext();
  const client = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const isOwner = Boolean(user?.id && item.author.id === user.id);
  const canEdit = adminManagement ? hasPermission("feed.edit") : isOwner;
  const canDelete = adminManagement ? hasPermission("feed.delete") : isOwner;
  const remove = useMutation({
    mutationFn: () =>
      adminManagement
        ? feedService.deleteAdminStory(item.id)
        : feedService.deleteStory(item.id),
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: [adminManagement ? "admin-feed-stories" : "feed-stories"],
      });
      toast.success("Story deleted");
      setDeleteOpen(false);
    },
    onError: (error: unknown) => {
      const value = error as {
        response?: { status?: number; data?: { message?: string } };
      };
      toast.error(
        value.response?.status === 403
          ? adminManagement
            ? "You don't have permission to manage this content."
            : "You can only manage your own content."
          : value.response?.status === 404
            ? "This content is no longer available."
            : value.response?.data?.message ||
              "Something went wrong. Please try again.",
      );
    },
  });
  const media = item.media[0];
  return (
    <article className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <button
        onClick={() => onSelect(item.id)}
        className="group relative block h-64 w-full bg-muted text-left"
      >
        {media?.type === "VIDEO" ? (
          <video
            src={media.url}
            muted
            playsInline
            className="h-full w-full object-cover"
          />
        ) : media?.url ? (
          <img
            src={media.url}
            alt={item.caption || "Story media"}
            className="h-full w-full object-cover transition group-hover:scale-105"
          />
        ) : (
          <span className="flex h-full items-center justify-center text-sm text-muted-foreground">
            No media preview
          </span>
        )}
        <span className="absolute bottom-0 w-full bg-black/60 p-2 text-sm text-white">
          {item.author.name}
        </span>
      </button>
      <div className="space-y-2 p-3">
        <p className="text-xs text-muted-foreground">
          Status: {item.status || "Not provided"} · Created: {new Date(item.createdAt).toLocaleDateString()}
          {item.expiresAt && ` · Expires: ${new Date(item.expiresAt).toLocaleDateString()}`}
        </p>
        {(item.vendor?.name || item.salon?.name || (hasBranchAccess && item.branch?.name) || item.staff?.name || item.city?.name) && (
          <p className="text-xs text-muted-foreground">
            {[item.vendor?.name && `Vendor: ${item.vendor.name}`, item.salon?.name && `Salon: ${item.salon.name}`, hasBranchAccess && item.branch?.name && `Branch: ${item.branch.name}`, item.staff?.name && `Staff: ${item.staff.name}`, item.city?.name && `City: ${item.city.name}`].filter(Boolean).join(" · ")}
          </p>
        )}
        <div className="flex items-start justify-between gap-2">
          <p className="line-clamp-2 min-h-10 text-sm">
            {item.caption || "Story update"}
          </p>
          {canEdit || canDelete ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Story actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canEdit && (
                  <DropdownMenuItem onSelect={() => setEditOpen(true)}>
                    <Pencil />
                    Edit
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => setShareOpen(true)}>
                  <Share2 />
                  Share
                </DropdownMenuItem>
                {canDelete && (
                  <DropdownMenuItem
                    className="text-destructive"
                    onSelect={() => setDeleteOpen(true)}
                  >
                    <Trash2 />
                    Delete
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShareOpen(true)}
              aria-label="Share story"
            >
              <Share2 />
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm" className="flex-1">
            <Link to={`/feed/stories/${item.id}`}>View details</Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShareOpen(true)}
          >
            Share
          </Button>
        </div>
      </div>
      <StoryEditorDialog
        story={item}
        open={editOpen}
        onOpenChange={setEditOpen}
        adminMode={adminManagement}
      />
      <DeleteDialog
        title="Delete this story?"
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
      <ShareDialog
        item={item}
        kind="story"
        open={shareOpen}
        onOpenChange={setShareOpen}
      />
    </article>
  );
}

export default function StoriesPage() {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const [selected, setSelected] = useState<string | null>(null);
  const appliedFilters = useFeedFiltersStore((state) => state.appliedFilters);
  const [pageState, setPageState] = useState({
    filters: appliedFilters,
    page: 1,
  });
  const page = pageState.filters === appliedFilters ? pageState.page : 1;
  const limit = 10;
  const query = useQuery<FeedPageResult<FeedStory>>({
    queryKey: ["admin-feed-stories", appliedFilters, page, limit],
    queryFn: ({ signal }) =>
      feedService.getAdminStories({ ...appliedFilters, page, limit }, signal),
    retry: false,
  });
  const stories = query.data?.items || [];
  const story = stories.find((item) => item.id === selected);
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Stories</h1>
          <p className="text-sm text-muted-foreground">
            Quick updates from your community.
          </p>
        </div>
        <Can permission="feed.create">
          <Button asChild>
            <Link to="/feed/stories/create">
              <Plus />
              Add story
            </Link>
          </Button>
        </Can>
      </header>
      <FeedFilterBar story />
      {query.isFetching && (
        <p role="status" className="py-3 text-center text-sm text-muted-foreground">
          Loading stories...
        </p>
      )}
      {query.isError && (
        <div className="py-12 text-center">
          <p className="text-destructive">
            {(query.error as { response?: { status?: number } })?.response?.status === 403
              ? "You don't have permission to view this content."
              : "Unable to load stories."}
          </p>
          <Button variant="outline" onClick={() => query.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {!query.isLoading && !query.isError && !stories.length && (
        <div className="rounded border border-dashed p-12 text-center text-muted-foreground">
          <p>No stories found for the selected filters.</p>
          <Button
            variant="outline"
            className="mt-3"
            onClick={() => useFeedFiltersStore.getState().clearFilters()}
          >
            Clear Filters
          </Button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {stories.map((item) => (
          <StoryCard
            key={item.id}
            item={item}
            onSelect={setSelected}
            hasBranchAccess={hasBranchAccess}
            adminManagement
          />
        ))}
      </div>
      {query.data?.pagination && (
        <FeedPaginationControls
          pagination={query.data.pagination}
          onPageChange={(nextPage) =>
            setPageState({ filters: appliedFilters, page: nextPage })
          }
        />
      )}
      {story && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
          onClick={() => setSelected(null)}
        >
          <div
            className="relative max-h-full max-w-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              variant="ghost"
              className="absolute right-2 top-2 text-white"
              onClick={() => setSelected(null)}
            >
              <X />
            </Button>
            {story.media[0]?.type === "VIDEO" ? (
              <video
                src={story.media[0].url}
                controls
                autoPlay
                className="max-h-[80vh] rounded"
              />
            ) : (
              <img
                src={story.media[0]?.url}
                alt={story.caption || ""}
                className="max-h-[80vh] rounded"
              />
            )}
            <p className="bg-black/70 p-3 text-white">{story.caption}</p>
          </div>
        </div>
      )}
    </main>
  );
}
