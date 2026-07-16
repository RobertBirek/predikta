import { useState } from "react";

const AGE_GATE_KEY = "predikta.age_gate.draws";

export function useAgeGate() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(AGE_GATE_KEY) !== "true";
    } catch {
      return true;
    }
  });

  const confirm = () => {
    try {
      localStorage.setItem(AGE_GATE_KEY, "true");
    } catch {
      // Ignore storage failures in privacy-restricted environments.
    }
    setOpen(false);
  };

  return { open, confirm };
}
