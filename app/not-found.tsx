import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import styles from "./not-found.module.css";

export const metadata: Metadata = {
  title: "Page not found | Finorra",
  description: "The page or customer record you requested could not be found.",
};

export default function NotFound() {
  return (
    <main className={styles.page}>
      <section aria-labelledby="not-found-title" className={styles.card}>
        <Link aria-label="Finorra home" className={styles.brand} href="/home">
          <Image
            alt=""
            height={36}
            src="/finora_assets/brand/finora-mark.svg"
            width={36}
          />
          <span>FINORRA</span>
        </Link>
        <span className={styles.eyebrow}>404 · PAGE OR RECORD NOT FOUND</span>
        <div aria-hidden="true" className={styles.mark}>404</div>
        <h1 id="not-found-title">We couldn’t find that page</h1>
        <p>
          The page or customer record may no longer be available, or the link may be incorrect.
          Return to the customer directory or choose a safe starting point.
        </p>
        <div className={styles.actions}>
          <Link className={styles.primaryAction} href="/admin/customers">
            Customer directory
          </Link>
          <Link className={styles.secondaryAction} href="/login">
            Log in
          </Link>
          <Link className={styles.homeLink} href="/home">
            Go to Finorra home
          </Link>
        </div>
      </section>
    </main>
  );
}
