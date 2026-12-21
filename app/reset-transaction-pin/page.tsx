import { Suspense } from "react";
import "../login/page.css";
import TransactionPinResetForm from "@/components/transaction-pin-reset-form";

type ResetTransactionPinPageProps = {
  searchParams: Promise<{ token?: string | string[] }>;
};

export default function ResetTransactionPinPage({ searchParams }: ResetTransactionPinPageProps) {
  return (
    <main className="authPage">
      <section className="authPanel">
        <div className="authCard">
          <a className="authBrand" href="/home"><span>FINORRA</span></a>
          <span className="authEyebrow">TRANSACTION SECURITY</span>
          <h2>Set a new transaction PIN</h2>
          <p className="authIntro">Choose a hard-to-guess four-digit PIN to authorize transactions.</p>
          <Suspense fallback={<p className="authIntro">Checking your reset link...</p>}>
            <ResetTransactionPinResult searchParams={searchParams} />
          </Suspense>
        </div>
      </section>
    </main>
  );
}

async function ResetTransactionPinResult({ searchParams }: ResetTransactionPinPageProps) {
  const { token } = await searchParams;
  return <TransactionPinResetForm token={typeof token === "string" ? token : ""} />;
}
