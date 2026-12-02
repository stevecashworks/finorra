"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";

type RevealSectionProps = ComponentProps<"section">;

export default function RevealSection({
  children,
  className,
  ...props
}: RevealSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const [armed, setArmed] = useState(false);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    if (
      !("IntersectionObserver" in window) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -48px 0px" },
    );

    setArmed(true);
    observer.observe(section);

    return () => observer.disconnect();
  }, []);

  const revealClass = [
    className,
    armed && "scrollReveal",
    isVisible && "isVisible",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section
      {...props}
      ref={sectionRef}
      className={revealClass}
    >
      {children}
    </section>
  );
}
