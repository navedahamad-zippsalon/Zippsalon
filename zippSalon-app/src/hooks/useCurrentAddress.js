import { useState } from "react";
import * as Location from "expo-location";

export function useCurrentAddress() {
  const [locLoading, setLocLoading] = useState(false);
  const [locError, setLocError] = useState(null);

  const clearLocError = () => setLocError(null);

  const fetchCurrentAddress = async () => {
    if (locLoading) return null;
    setLocLoading(true);
    setLocError(null);

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setLocError("Location permission denied. Please enter your address manually.");
        return null;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const [place] = await Location.reverseGeocodeAsync({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });

      if (!place) {
        setLocError("Could not detect address. Please enter manually.");
        return null;
      }

      const city = place.city || place.subregion || place.district || "";
      const streetLine = [place.name, place.street, place.district].filter(Boolean).join(", ");

      return {
        street: streetLine || city,
        city,
        state: place.region || "",
        postalCode: place.postalCode || "",
      };
    } catch {
      setLocError("Could not fetch location. Please enter manually.");
      return null;
    } finally {
      setLocLoading(false);
    }
  };

  return { locLoading, locError, clearLocError, fetchCurrentAddress };
}
