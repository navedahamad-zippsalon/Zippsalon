import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Heart,
  MessageCircle,
  MoreHorizontal,
  Share2,
  Eye,
  Pencil,
  Trash2,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { feedService } from "@/services/feed.service";
import type { FeedComment, FeedPost } from "@/types/feed";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useAuthStore } from "@/store/useAuthStore";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DeleteDialog, PostEditorDialog, ShareDialog } from "./FeedDialogs";
import { useBranchAccess, usePermissionContext } from "@/components/PermissionGuard";

export default function PostCard({
  post,
  adminManagement = false,
}: {
  post: FeedPost;
  adminManagement?: boolean;
}) {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const client = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const { hasPermission } = usePermissionContext();
  const [comment, setComment] = useState("");
  const [showComments, setShowComments] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const isOwner = Boolean(user?.id && post.author.id === user.id);
  const canEdit = adminManagement ? hasPermission("feed.edit") : isOwner;
  const canDelete = adminManagement ? hasPermission("feed.delete") : isOwner;
  const report = useMutation({
    mutationFn: (reason: string) => feedService.reportPost(post.id, reason),
  });
  useEffect(() => {
    if (!adminManagement) void feedService.recordView(post.id);
  }, [adminManagement, post.id]);
  const comments = useQuery<FeedComment[]>({
    queryKey: ["feed-comments", post.id],
    queryFn: () => feedService.getComments(post.id),
    enabled: showComments,
  });
  const like = useMutation({
    mutationFn: () =>
      post.isLiked
        ? feedService.unlikePost(post.id)
        : feedService.likePost(post.id),
    onSuccess: () => client.invalidateQueries({ queryKey: ["feed-posts"] }),
    onError: () => toast.error("Could not update like"),
  });
  const remove = useMutation({
    mutationFn: () =>
      adminManagement
        ? feedService.deleteAdminPost(post.id)
        : feedService.deletePost(post.id),
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: [adminManagement ? "admin-feed-posts" : "feed-posts"],
      });
      toast.success("Post deleted");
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
            : "You can only manage your own posts."
          : value.response?.status === 404
            ? "This content is no longer available."
            : value.response?.data?.message ||
              "Something went wrong. Please try again.",
      );
    },
  });
  const addComment = useMutation({
    mutationFn: () => feedService.addComment(post.id, comment),
    onSuccess: () => {
      setComment("");
      comments.refetch();
      client.invalidateQueries({ queryKey: ["feed-posts"] });
      toast.success("Comment added");
    },
    onError: () => toast.error("Could not add comment"),
  });
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div className="flex items-center gap-3">
          {post.author.avatarUrl ? (
            <img
              src={post.author.avatarUrl}
              className="h-10 w-10 rounded-full"
            />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 font-semibold">
              {post.author.name.charAt(0)}
            </div>
          )}
          <div>
            <p className="font-semibold">{post.author.name}</p>
            <p className="text-xs text-muted-foreground">
              {new Date(post.createdAt).toLocaleString()}
            </p>
          </div>
          <span
            className={`rounded-full px-2 py-1 text-xs font-medium ${post.status === "DRAFT" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}
          >
            {post.status === "DRAFT"
              ? "Pending"
              : post.status === "PUBLISHED"
                ? "Active"
                : post.status}
          </span>
        </div>
        {canEdit || canDelete ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Post actions">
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
            aria-label="Share post"
          >
            <Share2 />
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <p>{post.caption}</p>
        {(post.vendor?.name || post.salon?.name || (hasBranchAccess && post.branch?.name) || post.staff?.name || post.city?.name) && (
          <p className="text-xs text-muted-foreground">
            {[post.vendor?.name && `Vendor: ${post.vendor.name}`, post.salon?.name && `Salon: ${post.salon.name}`, hasBranchAccess && post.branch?.name && `Branch: ${post.branch.name}`, post.staff?.name && `Staff: ${post.staff.name}`, post.city?.name && `City: ${post.city.name}`].filter(Boolean).join(" · ")}
          </p>
        )}
        {post.media.length > 0 && (
          <div
            className={`grid gap-2 ${post.media.length > 1 ? "grid-cols-2" : ""}`}
          >
            {post.media.map((media) =>
              media.type === "VIDEO" ? (
                <video
                  key={media.url}
                  src={media.url}
                  controls
                  className="max-h-[28rem] w-full rounded object-cover"
                />
              ) : (
                <img
                  key={media.url}
                  src={media.url}
                  alt=""
                  className="max-h-[28rem] w-full rounded object-cover"
                />
              ),
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1 border-t pt-2">
          {!adminManagement && (
            <>
          <Button variant="ghost" onClick={() => like.mutate()}>
            <Heart
              className={post.isLiked ? "fill-current text-red-500" : ""}
            />{" "}
            {post.likeCount}
          </Button>
          <Button
            variant="ghost"
            onClick={() => setShowComments(!showComments)}
          >
            <MessageCircle /> {post.commentCount}
          </Button>
          <Button variant="ghost" onClick={() => setShareOpen(true)}>
            <Share2 /> {post.shareCount}
          </Button>
            </>
          )}
          <Button asChild variant="outline" size="sm">
            <Link to={`/feed/posts/${post.id}`}>View details</Link>
          </Button>
          {!adminManagement && (
          <Button
            variant="ghost"
            className="text-xs"
            onClick={() => {
              const reason = window.prompt(
                "Reason (SPAM, INAPPROPRIATE, COPYRIGHT, HARASSMENT, OTHER)",
                "OTHER",
              );
              if (reason?.trim()) report.mutate(reason.trim());
            }}
          >
            Report
          </Button>
          )}
          <span className="ml-auto text-xs text-muted-foreground">
            <Eye className="mr-1 inline h-4 w-4" />
            {post.viewCount}
          </span>
        </div>
        {showComments && (
          <div className="space-y-2 border-t pt-3">
            {comments.isLoading && (
              <p className="text-sm text-muted-foreground">Loading comments…</p>
            )}
            {comments.data?.map((item) => (
              <p key={item.id} className="text-sm">
                <b>{item.author.name}</b> {item.message}
              </p>
            ))}
            <div className="flex gap-2">
              <Input
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Write a comment…"
              />
              <Button
                disabled={!comment.trim() || addComment.isPending}
                onClick={() => addComment.mutate()}
              >
                Send
              </Button>
            </div>
          </div>
        )}
      </CardContent>
      <PostEditorDialog
        post={post}
        open={editOpen}
        onOpenChange={setEditOpen}
        adminMode={adminManagement}
      />
      <DeleteDialog
        title="Delete this post?"
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
      <ShareDialog
        item={post}
        kind="post"
        open={shareOpen}
        onOpenChange={setShareOpen}
      />
    </Card>
  );
}
