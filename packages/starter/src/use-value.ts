import { useState } from "react";
import { syncValue } from "./shared.ts";

/** A host-owned value follows the incoming one when the widget sends a new one, and is local between renders. */
export function useValue<T>(incoming: T) {
  const [value, setValue] = useState(incoming);
  const [previous, setPrevious] = useState(incoming);
  const [next, nextPrevious, changed] = syncValue(value, previous, incoming);
  if (changed) {
    setPrevious(nextPrevious);
    setValue(next);
  }
  return [next, setValue] as const;
}
