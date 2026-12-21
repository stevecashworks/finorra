import { Suspense } from "react";
import "../login/page.css";
import PasswordResetForm from "@/components/password-reset-form";

type ResetPasswordPageProps = {
  searchParams: Promise<{ token?: string | string[] }>;
};

export default function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  return (
    <main className="authPage">
      <section className="authPanel">
        <div className="authCard">
          <a className="authBrand" href="/home">
            <span>FINORRA</span>
          </a>
          <span className="authEyebrow">ACCOUNT RECOVERY</span>
          <h2>Set a new password</h2>
          <p className="authIntro">Choose a strong password you haven’t used for your Finorra account before.</p>
          <Suspense fallback={<p className="authIntro">Checking your reset link...</p>}>
            <ResetPasswordResult searchParams={searchParams} />
          </Suspense>
        </div>
      </section>
    </main>
  );
}

async function ResetPasswordResult({ searchParams }: ResetPasswordPageProps) {
  const { token } = await searchParams;

  return <PasswordResetForm token={typeof token === "string" ? token : ""} />;
}
