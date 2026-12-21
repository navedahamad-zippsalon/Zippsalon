import { useEffect, useState } from "react";
import { AppState } from "react-native";

// True while the app is open on screen, false when it goes to the background
// (home button, switching apps, screen locked). Used to pause videos.
export function useAppActive() {
  const [isActive, setIsActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setIsActive(state === "active");
    });
    return () => subscription.remove();
  }, []);

  return isActive;
}
