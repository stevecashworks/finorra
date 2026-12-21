"use client";

import Image from "next/image";
import { LogOut, ChevronDown } from "lucide-react";
import { signOut } from "next-auth/react";
import { useEffect, useId, useRef, useState } from "react";
import styles from "./account-menu.module.css";

type AccountMenuProps = {
  email?: string | null;
  image?: string | null;
  initials?: string;
  name?: string | null;
  variant?: "sidebar" | "topbar";
};

export default function AccountMenu({
  email,
  image,
  initials,
  name,
  variant = "topbar",
}: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const displayName = name?.trim() || email || "Your account";
  const fallbackInitials =
    initials || displayName.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase() || "F";

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div
      className={`${styles.root} ${styles[variant]}`}
      ref={containerRef}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => {
        if (!containerRef.current?.contains(document.activeElement)) setOpen(false);
      }}
      onBlur={(event) => {
        const nextTarget = event.relatedTarget;
        if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        className={styles.trigger}
        type="button"
        aria-label={`Account menu for ${displayName}`}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((isOpen) => !isOpen)}
      >
        <span className={styles.avatar}>
          {image ? (
            <Image className={styles.avatarImage} src={image} alt="" fill sizes="40px" />
          ) : (
            <span>{fallbackInitials}</span>
          )}
        </span>
        {variant === "sidebar" && (
          <span className={styles.profileText}>
            <strong>{displayName}</strong>
            <span>Personal account</span>
          </span>
        )}
        <ChevronDown aria-hidden="true" className={styles.chevron} size={15} />
      </button>

      {open && (
        <div className={styles.menu} id={menuId} role="menu" aria-label="Account options">
          <div className={styles.identity}>
            <strong>{displayName}</strong>
            {email && <span>{email}</span>}
          </div>
          <button
            className={styles.logout}
            type="button"
            role="menuitem"
            onClick={() => void signOut({ redirectTo: "/home" })}
          >
            <LogOut aria-hidden="true" size={16} />
            Log out
          </button>
        </div>
      )}
    </div>
  );
}
