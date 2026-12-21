import "../login/page.css";
import PasswordResetRequestForm from "@/components/password-reset-request-form";

export default function ForgotPasswordPage() {
  return (
    <main className="authPage">
      <section className="authPanel">
        <div className="authCard">
          <a className="authBrand" href="/home">
            <span>FINORRA</span>
          </a>
          <span className="authEyebrow">ACCOUNT RECOVERY</span>
          <h2>Forgot your password?</h2>
          <p className="authIntro">Enter the email address associated with your account and we’ll send a reset link if it supports password sign-in.</p>
          <PasswordResetRequestForm />
          <a className="authBackLink" href="/login">Back to log in</a>
        </div>
      </section>
    </main>
  );
}
