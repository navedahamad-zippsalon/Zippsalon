import { ScrollView, RefreshControl, StyleSheet, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { colors } from "../theme";

export function Screen({
  children,
  scroll = true,
  refreshing = false,
  onRefresh,
  bottomPad = 110,
  edges = ["top"],
  statusBarStyle = "dark",
  style,
  contentContainerStyle,
}) {
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView style={[styles.container, style]} edges={edges}>
      <StatusBar style={statusBarStyle} />
      {scroll ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            { paddingBottom: bottomPad + insets.bottom },
            contentContainerStyle,
          ]}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={!!refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flex, contentContainerStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  flex: {
    flex: 1,
  },
});