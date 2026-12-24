import { useEffect, useRef, useState } from "react";
import { Alert, Image, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import AppButton from "../../../../components/AppButton";
import RequestFeedback from "../../../../components/RequestFeedback";
import { staffColors as colors } from "../../../../theme/staffTheme";
import { useStaffPortfolio } from "../context/StaffPortfolioContext";
import { validatePhotos } from "../utils/portfolioHelpers";
import PortfolioModal from "./PortfolioModal";

export default function PortfolioComposer({ post, onClose }) {
  const portfolio = useStaffPortfolio();
  const [caption, setCaption] = useState(post?.caption || "");
  const [assets, setAssets] = useState([]);
  const [error, setError] = useState(null);
  const [picking, setPicking] = useState(false);
  const uploaded = useRef(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function pickPhotos() {
    setPicking(true);
    setError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: 10, quality: 0.9 });
      if (mounted.current && !result.canceled) {
        const photos = validatePhotos(result.assets);
        uploaded.current = null;
        setAssets(photos);
      }
    } catch (reason) { if (mounted.current) setError(reason.message || "Photos could not be selected."); }
    finally { if (mounted.current) setPicking(false); }
  }

  function close() {
    if (caption !== (post?.caption || "") || assets.length) {
      Alert.alert("Discard changes?", "Your unsaved changes will be lost.", [
        { text: "Keep editing", style: "cancel" }, { text: "Discard", style: "destructive", onPress: onClose },
      ]);
    } else onClose();
  }

  async function save() {
    setError(null);
    const success = post ? await portfolio.edit(post.id, caption.trim()) : await portfolio.publish(caption.trim(), assets, uploaded);
    if (success && mounted.current) onClose();
  }

  return <PortfolioModal title={post ? "Edit caption" : "New post"} busy={portfolio.busy || picking} onClose={close}>
    {!post && <>
      <Text style={styles.hint}>Share up to 10 photos of your work. JPG, PNG or WEBP, up to 10 MB each.</Text>
      <AppButton label={assets.length ? "Choose different photos" : "Choose photos"} onPress={pickPhotos} loading={picking} disabled={Boolean(portfolio.busy)} secondary />
      <View style={styles.photos}>{assets.map((asset, index) => <Image key={asset.uri + index} source={{ uri: asset.uri }} style={styles.photo} accessibilityLabel={`Selected photo ${index + 1}`} />)}</View>
      {!!assets.length && <Text style={styles.hint}>{assets.length} photos selected</Text>}
    </>}
    <Text style={styles.label}>Caption</Text>
    <TextInput accessibilityLabel="Post caption" style={styles.input} multiline placeholder="Tell clients about your work…" placeholderTextColor={colors.muted} value={caption} onChangeText={setCaption} editable={!portfolio.busy} />
    {!post && <Text style={styles.hint}>Published posts are public.</Text>}
    {(error || portfolio.actionError) && <RequestFeedback title="Could not save post" message={error || portfolio.actionError} />}
    <AppButton label={portfolio.busy || (post ? "Save caption" : "Publish post")} onPress={save} loading={Boolean(portfolio.busy)} disabled={picking || (!post && !assets.length)} />
  </PortfolioModal>;
}
const styles = StyleSheet.create({
  hint: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  label: { color: colors.text, fontSize: 14, fontWeight: "700" },
  input: { backgroundColor: colors.surface, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 16, minHeight: 140, textAlignVertical: "top", fontSize: 15 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photo: { width: 90, height: 90, borderRadius: 12 },
});
