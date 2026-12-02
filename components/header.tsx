"use client";

import Image from "next/image";
import { ChevronDown, Menu, X } from "lucide-react";
import { useState } from "react";
import ThemeToggle from "@/components/theme-toggle";

export default function Header() {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    {
      label: "Personal",
      href: "#personal",
      links: [
        ["Checking", "#personal"],
        ["Savings", "#insights"],
        ["The Finorra Card", "#open-account"],
      ],
    },
    {
      label: "Business",
      href: "#business",
      links: [
        ["Business banking", "#business"],
        ["Cash management", "#business"],
        ["Business card", "#open-account"],
      ],
    },
    {
      label: "Insights",
      href: "#insights",
      links: [
        ["Money journal", "#insights"],
        ["Planning", "#insights"],
        ["Financial health", "#achievements"],
      ],
    },
  ];

  return (
    <header className="header">
      <a className="brand" href="/home" aria-label="Finorra home">
        <Image
          src="/finora_assets/brand/finora-mark.svg"
          alt=""
          width={36}
          height={36}
          priority
        />
        <span>FINORA</span>
      </a>

      <nav className="nav" aria-label="Primary navigation">
        {navItems.map((item) => (
          <div className="navItem" key={item.label}>
            <button
              type="button"
              className="navTrigger"
              aria-expanded={openMenu === item.label}
              onClick={() => setOpenMenu(openMenu === item.label ? null : item.label)}
            >
              {item.label}
              <ChevronDown size={14} />
            </button>
            <div className={`navAccordion ${openMenu === item.label ? "navAccordionOpen" : ""}`}>
              {item.links.map(([label, href]) => (
                <a
                  key={label}
                  href={href}
                  onClick={() => setOpenMenu(null)}
                >
                  {label}
                </a>
              ))}
            </div>
          </div>
        ))}
        <a className="navLink" href="#about">Company</a>
      </nav>

      <div className="actions">
        <ThemeToggle />
        <a className="login" href="#login">Log in</a>
        <a className="openAccount" href="#open-account">Open account</a>
        <button
          type="button"
          className="menuButton"
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen(!mobileOpen)}
        >
          {mobileOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      <div className={`mobileMenu ${mobileOpen ? "mobileMenuOpen" : ""}`}>
        {navItems.map((item) => (
          <details key={item.label}>
            <summary>
              {item.label}
              <ChevronDown size={18} />
            </summary>
            <div className="mobileLinks">
              {item.links.map(([label, href]) => (
                <a key={label} href={href} onClick={() => setMobileOpen(false)}>
                  {label}
                </a>
              ))}
            </div>
          </details>
        ))}
        <a href="#about" onClick={() => setMobileOpen(false)}>Company</a>
        <a href="#login" onClick={() => setMobileOpen(false)}>Log in</a>
      </div>
    </header>
  );
}