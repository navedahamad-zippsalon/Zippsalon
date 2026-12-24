import { useState } from "react";
import { Alert, StyleSheet, Text } from "react-native";
import AppButton from "../../../../components/AppButton";
import RequestFeedback from "../../../../components/RequestFeedback";
import { staffColors as colors } from "../../../../theme/staffTheme";
import { useStaffPortfolio } from "../context/StaffPortfolioContext";
import PortfolioMedia from "./PortfolioMedia";
import PortfolioModal from "./PortfolioModal";

export default function PortfolioPostDetails({ post, onClose, onEdit }) {
  const portfolio = useStaffPortfolio();
  const [mediaError, setMediaError] = useState(null);
  function confirm(kind) {
    const deleting = kind === "delete";
    Alert.alert(deleting ? "Delete post?" : "Archive post?", deleting ? "This will remove the post from your portfolio." : "This post will be marked as archived.", [
      { text: "Cancel", style: "cancel" },
      { text: deleting ? "Delete" : "Archive", style: deleting ? "destructive" : "default", onPress: async () => {
        const success = deleting ? await portfolio.remove(post.id) : await portfolio.archive(post.id);
        if (success) onClose();
      } },
    ]);
  }
  const date = post.createdAt ? new Date(post.createdAt) : null;
  return <PortfolioModal title="Your post" busy={portfolio.busy} onClose={onClose}>
    {(post.media || []).map((media) => <PortfolioMedia key={media.id || media.url} media={media} onError={setMediaError} />)}
    {!!post.caption && <Text style={styles.caption}>{post.caption}</Text>}
    {post.status && <Text style={styles.info}>Status: {post.status}</Text>}
    {post.visibility && <Text style={styles.info}>Visibility: {post.visibility}</Text>}
    {date && !Number.isNaN(date.getTime()) && <Text style={styles.info}>{date.toLocaleDateString()}</Text>}
    {[["Likes", post.likesCount], ["Comments", post.commentsCount], ["Views", post.viewsCount], ["Shares", post.sharesCount]].map(([label, count]) => typeof count === "number" && <Text key={label} style={styles.info}>{label}: {count}</Text>)}
    {(portfolio.actionError || mediaError) && <RequestFeedback title="Post update" message={portfolio.actionError || mediaError} />}
    <AppButton label="Edit caption" secondary onPress={onEdit} disabled={Boolean(portfolio.busy)} />
    {post.status !== "ARCHIVED" && <AppButton label="Archive post" secondary onPress={() => confirm("archive")} disabled={Boolean(portfolio.busy)} />}
    <AppButton label={portfolio.busy || "Delete post"} secondary onPress={() => confirm("delete")} loading={Boolean(portfolio.busy)} />
  </PortfolioModal>;
}
const styles = StyleSheet.create({
  caption: { color: colors.text, fontSize: 17, lineHeight: 25, fontWeight: "600" },
  info: { color: colors.muted, fontSize: 13 },
});
