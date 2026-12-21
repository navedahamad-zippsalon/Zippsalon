import { useEffect, useState } from "react";

// Returns `value` only after it has stopped changing for `delay` ms.
export function useDebounce(value, delay = 300) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay);
    // Typing again (or leaving the screen) cancels the timer
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debouncedValue;
}
