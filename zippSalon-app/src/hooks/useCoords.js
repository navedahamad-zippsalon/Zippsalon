import { useCallback, useEffect, useState } from "react";
import * as Location from "expo-location";

// Asks for location permission and returns the user's current coordinates and city.
//
// status is one of:
//   "idle"     - not asked yet (only while `enabled` is false)
//   "loading"  - still asking for permission or waiting for GPS
//   "granted"  - coords are ready
//   "denied"   - the user said no, or GPS failed
//
// canAskAgain is false when the user blocked the permission for good;
// in that case the only way back is the phone's Settings app.
//
// enabled: pass false to wait before asking (e.g. Discover only asks when the
// Nearby tab is opened). It asks once, the first time `enabled` becomes true.
export function useCoords({ enabled = true } = {}) {
  const [coords, setCoords] = useState(null);
  const [city, setCity] = useState(null);
  const [status, setStatus] = useState("idle");
  const [canAskAgain, setCanAskAgain] = useState(true);

  const requestLocation = useCallback(async () => {
    setStatus("loading");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      setCanAskAgain(permission.canAskAgain !== false);

      if (permission.status !== "granted") {
        setStatus("denied");
        return;
      }

      const lastKnown = await Location.getLastKnownPositionAsync();
      const position =
        lastKnown || (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));

      if (!position?.coords) {
        setStatus("denied");
        return;
      }

      const nextCoords = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      };
      setCoords(nextCoords);
      setStatus("granted");

      // The city name is a nice extra, so a failed lookup is ignored.
      const places = await Location.reverseGeocodeAsync(nextCoords).catch(() => []);
      const cityName = places?.[0]?.city || places?.[0]?.subregion || places?.[0]?.region;
      if (cityName) setCity(cityName);
    } catch {
      setStatus("denied");
    }
  }, []);

  useEffect(() => {
    if (enabled && status === "idle") requestLocation();
  }, [enabled, status, requestLocation]);

  return { coords, city, status, canAskAgain, retry: requestLocation };
}
