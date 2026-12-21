import { useEffect, useRef, useState } from "react";
import { FlatList, View, Text, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { colors, gradients } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

const FALLBACK_GRADIENTS = [gradients.brand, gradients.primary, gradients.gold];

export function HeroCarousel({ slides = [], onPress }) {
  const { width } = useWindowDimensions();
  const cardW = width - 40;
  const step = cardW + 14;
  const ref = useRef(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (slides.length < 2) return;
    const t = setInterval(() => {
      const next = (index + 1) % slides.length;
      ref.current?.scrollToOffset({ offset: next * step, animated: true });
      setIndex(next);
    }, 4500);
    return () => clearInterval(t);
  }, [index, slides.length, step]);

  if (!slides.length) return null;

  return (
    <View style={{ marginTop: 18 }}>
      <FlatList
        ref={ref}
        data={slides}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(s, idx) => String(s.id ?? idx)}
        snapToInterval={step}
        snapToAlignment="start"
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
        onMomentumScrollEnd={(e) => {
          const nextIdx = Math.round(e.nativeEvent.contentOffset.x / step);
          if (Number.isFinite(nextIdx)) setIndex(nextIdx);
        }}
        renderItem={({ item, index: idx }) => {
          const mediaUri = item.mediaType !== "TEXT" ? item.mediaUrl || item.thumbnailUrl || item.image : null;
          const badge = item.house
            ? "Featured"
            : item.salon?.name
            ? item.salon.name
            : "Sponsored";
          const eyebrow = item.brand || item.service?.name || "ZippSalon Spotlight";
          const headline = item.title || item.tag || "Special Salon Offer";
          const cta = item.actionButtonName || item.cta || "Explore";
          const slideColors = item.colors || FALLBACK_GRADIENTS[idx % FALLBACK_GRADIENTS.length];

          return (
            <Pressable
              onPress={() => onPress?.(item)}
              style={({ pressed }) => [pressed && { opacity: 0.94, transform: [{ scale: 0.99 }] }]}
            >
              <View style={[styles.slide, { width: cardW }]}>
                {mediaUri ? (
                  <>
                    <Image source={{ uri: mediaUri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
                    <LinearGradient
                      colors={["rgba(36, 18, 32, 0.25)", "rgba(36, 18, 32, 0.88)"]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 0, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                  </>
                ) : (
                  <LinearGradient colors={slideColors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                )}

                <Text style={styles.adtag}>{badge}</Text>
                <View>
                  <Text style={styles.brand} numberOfLines={1}>
                    {eyebrow.toUpperCase()}
                  </Text>
                  <Text style={styles.tag} numberOfLines={2}>
                    {headline}
                  </Text>
                </View>
                <Text style={styles.cta}>{cta} →</Text>
              </View>
            </Pressable>
          );
        }}
      />
      {slides.length > 1 ? (
        <View style={styles.dots}>
          {slides.map((s, i) => (
            <View key={String(s.id ?? i)} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slide: {
    height: 156,
    borderRadius: 22,
    padding: 16,
    justifyContent: "space-between",
    overflow: "hidden",
  },
  adtag: {
    alignSelf: "flex-start",
    ...fonts.mono,
    fontSize: 9.5,
    color: colors.white,
    backgroundColor: colors.whiteSoft,
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: 999,
    overflow: "hidden",
  },
  brand: { ...fonts.mono, fontSize: 10, letterSpacing: 1.1, color: "rgba(255,255,255,0.82)" },
  tag: { ...fonts.heading, fontSize: 20, color: colors.white, marginTop: 3 },
  cta: { ...fonts.heavy, fontSize: 13, color: colors.white },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.line },
  dotOn: { width: 18, backgroundColor: colors.primary },
});
