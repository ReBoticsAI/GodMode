import { useEffect, useState } from "react";

/**
 * Portrait when the viewport is taller than it is wide. Used by the chat shell
 * to split chat vs the secondary drawer horizontally (portrait) or vertically
 * (landscape).
 */
export function useShellPortrait(): boolean {
  const [portrait, setPortrait] = useState<boolean>(() =>
    typeof window === "undefined"
      ? false
      : window.innerHeight > window.innerWidth
  );

  useEffect(() => {
    const update = () => {
      setPortrait(window.innerHeight > window.innerWidth);
    };
    update();
    window.addEventListener("resize", update);
    const mql = window.matchMedia("(orientation: portrait)");
    mql.addEventListener("change", update);
    return () => {
      window.removeEventListener("resize", update);
      mql.removeEventListener("change", update);
    };
  }, []);

  return portrait;
}
