import styles from "@/app/admin/operations.module.css";

export default function GmailSetupForm() {
  return (
    <form action="/api/gmail/oauth/start" className={styles.gmailForm} method="post">
      <button className={styles.gmailButton} type="submit">
        Authenticate Gmail
      </button>
    </form>
  );
}
