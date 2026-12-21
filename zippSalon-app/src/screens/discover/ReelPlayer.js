import { useEffect, useState } from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useEvent } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { colors } from "../../theme/colors";

// Plays one reel. The Discover screen only mounts this for the reel that is on screen,
// so there is never more than one video player at a time. When the reel scrolls away
// (or the user leaves the tab), this unmounts and the player is released automatically.
//
// autoplay: start playing on its own (we only do this on Wi-Fi).
// Without autoplay the user taps the video to start it.
export function ReelPlayer({ uri, autoplay, style }) {
  const [muted, setMuted] = useState(true);

  const player = useVideoPlayer(uri, (newPlayer) => {
    newPlayer.loop = true;
    newPlayer.muted = true;
  });

  // Keeps `isPlaying` in sync with the player, so we know when to show the play icon.
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });

  useEffect(() => {
    if (autoplay) player.play();
  }, [autoplay, player]);

  function togglePlay() {
    if (isPlaying) {
      player.pause();
    } else {
      player.play();
    }
  }

  function toggleMute() {
    player.muted = !muted;
    setMuted(!muted);
  }

  return (
    <View style={style}>
      <VideoView player={player} style={styles.fill} contentFit="cover" nativeControls={false} />

      <Pressable
        style={styles.fill}
        onPress={togglePlay}
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? "Pause video" : "Play video"}
      >
        {!isPlaying && (
          <View style={styles.center}>
            <View style={styles.playButton}>
              <Ionicons name="play" size={24} color={colors.white} />
            </View>
          </View>
        )}
      </Pressable>

      <Pressable
        style={styles.muteButton}
        onPress={toggleMute}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={muted ? "Turn sound on" : "Turn sound off"}
      >
        <Ionicons name={muted ? "volume-mute" : "volume-high"} size={16} color={colors.white} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  playButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 3,
  },
  muteButton: {
    position: "absolute",
    right: 12,
    bottom: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
  },
});
