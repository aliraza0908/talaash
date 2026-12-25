"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Enter-only ellipse reveal on route change.
 * It never intercepts navigation: the overlay is pointer-events-none
 * and simply shrinks away to reveal the new page, so auth flows and
 * App Router navigation are untouched.
 */
export default function RouteTransition() {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (reduce) return;
    setShow(true);
    const timer = setTimeout(() => setShow(false), 780);
    return () => clearTimeout(timer);
  }, [pathname, reduce]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key={pathname}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center overflow-hidden"
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          <motion.div
            className="rounded-[50%] bg-gradient-to-br from-sageLight via-lavender to-plum"
            initial={{ width: "150vmax", height: "150vmax", scale: 1 }}
            animate={{ width: "150vmax", height: "150vmax", scale: 0 }}
            transition={{ duration: 0.72, ease: [0.76, 0, 0.24, 1] }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
