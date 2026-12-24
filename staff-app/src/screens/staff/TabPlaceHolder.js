import { StyleSheet, Text, View } from "react-native";

export default function TabPlaceHolder({ route }) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{route.name}</Text>
      <Text style={styles.description}>We will build this screen next.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FAFAFC",
    padding: 24,
  },
  title: {
    fontSize: 26,
    fontWeight: "700",
    color: "#12121C",
    marginBottom: 12,
  },
  description: {
    color: "#747483",
    fontSize: 14,
  },
});
