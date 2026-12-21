import { useState } from "react";
import {
  View,
  Text,
  Modal,
  Pressable,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppText } from "../../components/AppText";
import { Thumb } from "../../components/Thumb";
import { EmptyState, ErrorState } from "../../components/States";
import { useToast } from "../../components/Toast";
import { useAuth } from "../../hooks/useAuth";
import { feedApi, feedErrorMessage } from "../../api/feed";
import { colors, radius } from "../../theme/colors";
import { fonts } from "../../theme/fonts";
import { timeAgo } from "../../utils/format";

const MAX_LENGTH = 500; // same limit as the server

const commentsKey = (postId) => ["comments", postId];

// Bottom sheet with a post's comments and a box to add one.
// `post` is the post whose comments are open, or null when the sheet is closed.
export function CommentsSheet({ post, onClose, onCountChange }) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const postId = post?.id;
  const comments = useQuery({
    queryKey: commentsKey(postId),
    queryFn: () => feedApi.comments(postId),
    enabled: Boolean(postId),
  });

  // Clear any half-typed text so it doesn't show up on the next post's comments.
  function close() {
    setText("");
    onClose();
  }

  async function sendComment() {
    const message = text.trim();
    if (!message || sending) return;

    setSending(true);
    try {
      const newComment = await feedApi.addComment(postId, message);
      queryClient.setQueryData(commentsKey(postId), (list = []) => [...list, newComment]);
      onCountChange(postId, 1);
      setText("");
    } catch (error) {
      // The text stays in the box so the user can try again.
      toast(feedErrorMessage(error), "error");
    } finally {
      setSending(false);
    }
  }

  function confirmDelete(comment) {
    Alert.alert("Delete comment?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteComment(comment) },
    ]);
  }

  async function deleteComment(comment) {
    const previous = queryClient.getQueryData(commentsKey(postId));
    queryClient.setQueryData(commentsKey(postId), (list = []) => list.filter((c) => c.id !== comment.id));
    onCountChange(postId, -1);

    try {
      await feedApi.deleteComment(comment.id);
    } catch (error) {
      queryClient.setQueryData(commentsKey(postId), previous);
      onCountChange(postId, 1);
      toast(feedErrorMessage(error), "error");
    }
  }

  function renderComment({ item }) {
    const isMine = Boolean(user?.id) && item.userId === user.id;
    return (
      <View style={styles.comment}>
        <Thumb seed={item.userId || item.id} style={styles.avatar} />
        <View style={styles.commentBody}>
          <Text style={styles.commentAuthor}>
            {item.authorName} <Text style={styles.commentTime}>{timeAgo(item.createdAt)}</Text>
          </Text>
          <Text style={styles.commentText}>{item.message}</Text>
        </View>
        {isMine && (
          <Pressable
            onPress={() => confirmDelete(item)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Delete comment"
          >
            <Ionicons name="trash-outline" size={16} color={colors.muted} />
          </Pressable>
        )}
      </View>
    );
  }

  function renderEmpty() {
    if (comments.isPending) {
      return <ActivityIndicator style={styles.loader} color={colors.primary} />;
    }
    if (comments.isError) {
      return <ErrorState message={feedErrorMessage(comments.error)} onRetry={comments.refetch} />;
    }
    return <EmptyState icon="chat" title="No comments yet" message="Be the first to say something nice." />;
  }

  const canSend = text.trim().length > 0 && !sending;

  return (
    <Modal visible={Boolean(post)} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {/* Tapping the dark area above the sheet closes it. */}
        <Pressable style={styles.dismissArea} onPress={close} accessibilityLabel="Close comments" />

        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.header}>
            <AppText variant="h3">Comments</AppText>
            <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={colors.ink} />
            </Pressable>
          </View>

          <FlatList
            data={comments.data ?? []}
            keyExtractor={(comment) => comment.id}
            renderItem={renderComment}
            ListEmptyComponent={renderEmpty()}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
          />

          <View style={styles.inputRow}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Add a comment…"
              placeholderTextColor={colors.muted}
              maxLength={MAX_LENGTH}
              multiline
              style={styles.input}
            />
            <Pressable
              onPress={sendComment}
              disabled={!canSend}
              style={[styles.sendButton, !canSend && styles.sendButtonDisabled]}
              accessibilityRole="button"
              accessibilityLabel="Post comment"
            >
              {sending ? (
                <ActivityIndicator size="small" color={colors.white} />
              ) : (
                <Ionicons name="arrow-up" size={18} color={colors.white} />
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "flex-end",
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    height: "75%",
    backgroundColor: colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 16,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    flexGrow: 1,
  },
  loader: {
    marginTop: 40,
  },
  comment: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingVertical: 10,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  commentBody: {
    flex: 1,
  },
  commentAuthor: {
    ...fonts.heavy,
    fontSize: 13,
    color: colors.ink,
  },
  commentTime: {
    ...fonts.body,
    fontSize: 11.5,
    color: colors.muted,
  },
  commentText: {
    ...fonts.body,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.inkSoft,
    marginTop: 2,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  input: {
    flex: 1,
    maxHeight: 100,
    minHeight: 42,
    paddingHorizontal: 14,
    paddingTop: 11,
    paddingBottom: 11,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    ...fonts.body,
    fontSize: 14,
    color: colors.ink,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  sendButtonDisabled: {
    opacity: 0.4,
  },
});
