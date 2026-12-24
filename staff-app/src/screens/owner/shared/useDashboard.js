import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { useAuth } from "../../../hooks/useAuth";
import { getOwnerDashboard } from "./dashboardApi";

// Turns an error into a sentence the owner can understand.
function getErrorMessage(error) {
  const serverMessage = error.response?.data?.message;

  if (serverMessage) {
    return serverMessage;
  }
  if (error.code === "ECONNABORTED") {
    return "The server took too long to answer. Please try again.";
  }
  if (!error.response) {
    return "Could not reach the server. Check your internet and that the backend is running.";
  }
  return "Something went wrong while loading the numbers.";
}

// A "custom hook": a reusable piece of logic that both Owner screens use.
// It loads the dashboard for a period and keeps track of:
//   dashboard    -> the data (null until it arrives)
//   isLoading    -> true while we are waiting for the server
//   errorMessage -> text to show if something failed ("" when all is fine)
//   reload       -> a function to load the data again (for pull-to-refresh / Try again)
export function useDashboard(period) {
  const { signOut } = useAuth();

  const [dashboard, setDashboard] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  // Every request gets a number. If the owner taps "Today" then quickly "This week",
  // the "Today" answer might arrive last. We only keep the answer of the newest request.
  const latestRequestNumber = useRef(0);

  const loadDashboard = useCallback(async () => {
    latestRequestNumber.current = latestRequestNumber.current + 1;
    const myRequestNumber = latestRequestNumber.current;

    setIsLoading(true);
    setErrorMessage("");

    try {
      const result = await getOwnerDashboard(period);

      // A newer request was started while we waited, so ignore this old answer.
      if (myRequestNumber !== latestRequestNumber.current) {
        return;
      }

      setDashboard(result);
    } catch (error) {
      if (myRequestNumber !== latestRequestNumber.current) {
        return;
      }

      // 401 means the login has expired, so send the owner back to the login screen.
      if (error.response?.status === 401) {
        await signOut();
        return;
      }

      // Clear old numbers so we never show out-of-date money next to an error.
      setDashboard(null);
      setErrorMessage(getErrorMessage(error));
    } finally {
      if (myRequestNumber === latestRequestNumber.current) {
        setIsLoading(false);
      }
    }
  }, [period, signOut]);

  // When the period changes (e.g. Today -> This week), clear the old numbers
  // so the screen shows a loading spinner instead of the wrong period's numbers.
  useEffect(() => {
    setDashboard(null);
  }, [period]);

  // Load the data every time this screen is opened (focused),
  // and again whenever "loadDashboard" changes (which happens when the period changes).
  useFocusEffect(
    useCallback(() => {
      loadDashboard();
    }, [loadDashboard])
  );

  return {
    dashboard,
    isLoading,
    errorMessage,
    reload: loadDashboard,
  };
}
