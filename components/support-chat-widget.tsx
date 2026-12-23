"use client";

import { MessageCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import CustomerSupportChat from "@/components/customer-support-chat";
import styles from "./support-chat-widget.module.css";

export default function SupportChatWidget() {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  return (
    <div className={styles.widget}>
      <section
        className={styles.panel}
        aria-label="Finorra support chat"
        hidden={!open}
        id="finorra-support-chat"
        role="region"
      >
        {open && <CustomerSupportChat compact />}
      </section>
      <button
        ref={toggleRef}
        aria-controls="finorra-support-chat"
        aria-expanded={open}
        aria-label={open ? "Close Finorra support chat" : "Open Finorra support chat"}
        className={styles.toggle}
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        {open ? <X size={19} aria-hidden="true" /> : <MessageCircle size={19} aria-hidden="true" />}
        <span>{open ? "Close chat" : "Chat with us"}</span>
      </button>
    </div>
  );
}
