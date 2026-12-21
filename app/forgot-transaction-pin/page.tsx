import "../login/page.css";
import TransactionPinResetRequestForm from "@/components/transaction-pin-reset-request-form";

export default function ForgotTransactionPinPage() {
  return (
    <main className="authPage">
      <section className="authPanel">
        <div className="authCard">
          <a className="authBrand" href="/home"><span>FINORRA</span></a>
          <span className="authEyebrow">TRANSACTION SECURITY</span>
          <h2>Forgot your PIN?</h2>
          <p className="authIntro">Reset it securely using the email address associated with your account.</p>
          <TransactionPinResetRequestForm />
        </div>
      </section>
    </main>
  );
}
