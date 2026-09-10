"use client";

import { useCallback, useRef, useState, useTransition } from "react";

export default function useLocalAction(interactionLocked: boolean) {
  const [isPending, startTransition] = useTransition();
  const [activeActionKey, setActiveActionKey] = useState<string>();
  const inFlight = useRef(false);

  const runAction = useCallback((action: () => Promise<void>, actionKey?: string) => {
    if (interactionLocked || isPending || inFlight.current) return false;

    inFlight.current = true;
    setActiveActionKey(actionKey);

    let request: Promise<void>;
    try {
      request = action();
    } catch (error) {
      inFlight.current = false;
      setActiveActionKey(undefined);
      throw error;
    }

    startTransition(async () => {
      try {
        await request;
      } finally {
        inFlight.current = false;
        setActiveActionKey(undefined);
      }
    });
    return true;
  }, [interactionLocked, isPending]);

  return { isPending, activeActionKey, runAction };
}
