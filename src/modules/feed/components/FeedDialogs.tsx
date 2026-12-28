import { useState } from "react";
import {
  Copy,
  Mail,
  MessageCircle,
  Send,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { feedService } from "@/services/feed.service";
import type { FeedMedia, FeedPost, FeedStory } from "@/types/feed";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import MediaPicker from "./MediaPicker";
import FeedLocationFields from "./FeedLocationFields";
import { toast } from "sonner";
import { useBranchAccess } from "@/components/PermissionGuard";

type ApiError = {
  response?: { status?: number; data?: { message?: string } };
  name?: string;
};
const errorMessage = (error: unknown, fallback: string, adminMode = false) => {
  const value = error as ApiError;
  if (value.response?.status === 403)
    return adminMode
      ? "You don't have permission to manage this content."
      : "You can only manage your own content.";
  if (value.response?.status === 404)
    return "This content is no longer available.";
  return value.response?.data?.message || fallback;
};

const canonicalUrl = (
  item: {
    id: string;
    shareUrl?: string;
    publicUrl?: string;
    slug?: string;
    publicId?: string;
  },
  kind: "post" | "story",
) => {
  const value = item.shareUrl || item.publicUrl;
  if (value)
    return value.startsWith("http")
      ? value
      : `${window.location.origin}${value.startsWith("/") ? "" : "/"}${value}`;
  const identifier = item.slug || item.publicId || item.id;
  return `${window.location.origin}/share/${kind}/${identifier}`;
};

export function ShareDialog({
  item,
  kind,
  open,
  onOpenChange,
}: {
  item: FeedPost | FeedStory;
  kind: "post" | "story";
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const url = canonicalUrl(item, kind);
  const title = `${kind === "post" ? "Post" : "Story"} from ${item.author.name}`;
  const text = `Check out this ${kind} from ${item.author.name}`;
  const track = async (platform: string) => {
    if (kind === "post") {
      try {
        await feedService.sharePost(item.id, platform);
        await client.invalidateQueries({ queryKey: ["feed-posts"] });
      } catch {
        /* External sharing already completed. */
      }
    }
  };
  const action = async (platform: string, openExternal: () => void) => {
    setBusy(true);
    try {
      openExternal();
      await track(platform);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    setBusy(true);
    try {
      await navigator.clipboard.writeText(url);
      await track("COPY_LINK");
      toast.success("Link copied!");
    } catch {
      toast.error("Could not copy the link. Please copy it manually.");
    } finally {
      setBusy(false);
    }
  };
  const nativeShare = async () => {
    if (!navigator.share) return;
    setBusy(true);
    try {
      await navigator.share({ title, text, url });
      await track("NATIVE");
    } catch (error: unknown) {
      if ((error as ApiError).name !== "AbortError")
        toast.error("Could not open sharing options.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] max-w-md overflow-y-auto sm:w-full">
        <DialogHeader>
          <DialogTitle>Share {kind}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Button variant="outline" disabled={busy} onClick={() => void copy()}>
            <Copy />
            Copy Link
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void action("WHATSAPP", () =>
                window.open(
                  `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`,
                  "_blank",
                  "noopener,noreferrer",
                ),
              )
            }
          >
            <MessageCircle />
            WhatsApp
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void action("FACEBOOK", () =>
                window.open(
                  `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
                  "_blank",
                  "noopener,noreferrer",
                ),
              )
            }
          >
            <Share2 />
            Facebook
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void action("X", () =>
                window.open(
                  `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,
                  "_blank",
                  "noopener,noreferrer",
                ),
              )
            }
          >
            <X />X
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void action("TELEGRAM", () =>
                window.open(
                  `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
                  "_blank",
                  "noopener,noreferrer",
                ),
              )
            }
          >
            <Send />
            Telegram
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void action("EMAIL", () => {
                window.location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`${text}\n${url}`)}`;
              })
            }
          >
            <Mail />
            Email
          </Button>
          {"share" in navigator && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void nativeShare()}
            >
              <Share2 />
              More
            </Button>
          )}
        </div>
        <p className="break-all rounded-md bg-muted p-2 text-xs text-muted-foreground">
          {url}
        </p>
      </DialogContent>
    </Dialog>
  );
}

export function PostEditorDialog({
  post,
  open,
  onOpenChange,
  adminMode = false,
}: {
  post: FeedPost | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  adminMode?: boolean;
}) {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const client = useQueryClient();
  const [caption, setCaption] = useState(post?.caption || "");
  const [media, setMedia] = useState<FeedMedia[]>(post?.media || []);
  const [salonId, setSalonId] = useState(post?.salon?.id || "");
  const [branchId, setBranchId] = useState(post?.branch?.id || "");
  const [status, setStatus] = useState(post?.status || "PUBLISHED");
  const [visibility, setVisibility] = useState(post?.visibility || "PUBLIC");
  const mutation = useMutation({
    mutationFn: () =>
      adminMode
        ? feedService.updateAdminPost(post!.id, {
            caption,
            media,
            status: status as "DRAFT" | "PUBLISHED" | "ARCHIVED",
          })
        : feedService.updatePost(post!.id, {
            caption,
            media,
            salonId,
            ...(hasBranchAccess && branchId ? { branchId } : {}),
            status: status as "DRAFT" | "PUBLISHED" | "ARCHIVED",
            visibility: !hasBranchAccess && visibility === "BRANCH" ? "SALON" : visibility,
          }),
    onSuccess: () => {
      if (adminMode) {
        void client.invalidateQueries({ queryKey: ["admin-feed-posts"] });
      } else {
        void client.invalidateQueries({ queryKey: ["feed-posts"] });
        void client.invalidateQueries({ queryKey: ["feed-post", post?.id] });
      }
      toast.success("Post updated");
      onOpenChange(false);
    },
    onError: (error) =>
      toast.error(errorMessage(error, "Could not update post", adminMode)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit post</DialogTitle>
        </DialogHeader>
        {post && (
          <div className="space-y-4">
            <MediaPicker value={media} onChange={setMedia} />
            <Textarea
              maxLength={2200}
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
            />
            {!adminMode && (
              <FeedLocationFields
                salonId={salonId}
                branchId={branchId}
                onSalonChange={setSalonId}
                onBranchChange={setBranchId}
              />
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {!adminMode && (
                <select
                  className="h-10 rounded-md border bg-background px-3"
                  value={!hasBranchAccess && visibility === "BRANCH" ? "SALON" : visibility}
                  onChange={(event) =>
                    setVisibility(event.target.value as typeof visibility)
                  }
                >
                  <option value="PUBLIC">Public</option>
                  <option value="SALON">Salon</option>
                  {hasBranchAccess && <option value="BRANCH">Branch</option>}
                  <option value="PRIVATE">Private</option>
                </select>
              )}
              <select
                className="h-10 rounded-md border bg-background px-3"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="PUBLISHED">Active</option>
                <option value="DRAFT">Pending</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!post || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? "Saving..." : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function StoryEditorDialog({
  story,
  open,
  onOpenChange,
  adminMode = false,
}: {
  story: FeedStory | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  adminMode?: boolean;
}) {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const client = useQueryClient();
  const [caption, setCaption] = useState(story?.caption || "");
  const [media, setMedia] = useState<FeedMedia[]>(story?.media || []);
  const [salonId, setSalonId] = useState(story?.salon?.id || "");
  const [branchId, setBranchId] = useState(story?.branch?.id || "");
  const mutation = useMutation({
    mutationFn: () =>
      adminMode
        ? feedService.updateAdminStory(story!.id, { caption, media })
        : feedService.updateStory(story!.id, {
            caption,
            media,
            salonId,
            ...(hasBranchAccess && branchId ? { branchId } : {}),
          }),
    onSuccess: () => {
      if (adminMode) {
        void client.invalidateQueries({ queryKey: ["admin-feed-stories"] });
      } else {
        void client.invalidateQueries({ queryKey: ["feed-stories"] });
        void client.invalidateQueries({ queryKey: ["feed-story", story?.id] });
      }
      toast.success("Story updated");
      onOpenChange(false);
    },
    onError: (error) =>
      toast.error(errorMessage(error, "Could not update story", adminMode)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit story</DialogTitle>
        </DialogHeader>
        {story && (
          <div className="space-y-4">
            <MediaPicker value={media} onChange={setMedia} multiple={false} />
            <Input
              maxLength={2200}
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
            />
            {!adminMode && (
              <FeedLocationFields
                salonId={salonId}
                branchId={branchId}
                onSalonChange={setSalonId}
                onBranchChange={setBranchId}
              />
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!story || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? "Saving..." : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteDialog({
  open,
  onOpenChange,
  title,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button variant="destructive" disabled={pending} onClick={onConfirm}>
            <Trash2 />
            {pending ? "Deleting..." : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
