"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Eye, EyeOff } from "lucide-react";
import { FormEvent, useState } from "react";

export default function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [pending, setPending] = useState<"credentials" | "google" | null>(null);
  const [error, setError] = useState("");

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending("credentials");
    setError("");

    try {
      const result = await signIn("credentials", {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
        redirectTo: "/dashboard",
      });

      if (!result?.ok || result.error) {
        setError("We couldn't sign you in. Check your email and password, and verify your email address.");
        return;
      }

      router.replace("/dashboard");
    } catch (signInError) {
      console.error("Email sign-in failed", signInError);
      setError("Sign-in is temporarily unavailable. Please try again.");
    } finally {
      setPending(null);
    }
  }

  async function submitGoogle() {
    setPending("google");
    setError("");

    try {
      await signIn("google", { redirectTo: "/dashboard" });
    } catch (signInError) {
      console.error("Google sign-in failed", signInError);
      setPending(null);
      setError("Google sign-in couldn't be started. Please try again.");
    }
  }

  return (
    <main className="authPage">
      <section className="authLayout">
        <div className="authVisual">
          <a className="authBrand" href="/home">
            <Image src="/finora_assets/brand/finora-mark.svg" alt="" width={38} height={38} />
            <span>FINORRA</span>
          </a>
          <div className="authVisualCopy">
            <span className="authEyebrow">WELCOME BACK</span>
            <h1>Your finances, in focus.</h1>
            <p>Pick up right where you left off with a clearer view of your money.</p>
          </div>
          <span className="authVisualFoot">Banking, made clear.</span>
        </div>

        <div className="authPanel">
          <div className="authMobileBrand">
            <Image src="/finora_assets/brand/finora-mark.svg" alt="" width={34} height={34} />
            <span>FINORRA</span>
          </div>
          <div className="authCard">
            <span className="authEyebrow">YOUR ACCOUNT</span>
            <h2>Log in to Finorra</h2>
            <p className="authIntro">Enter your details to securely access your account.</p>

            <button
              className="authGoogleButton"
              type="button"
              onClick={submitGoogle}
              disabled={pending !== null}
              aria-busy={pending === "google"}
            >
              <span className="authGoogleMark" aria-hidden="true">G</span>
              {pending === "google" ? "Connecting to Google..." : "Continue with Google"}
            </button>

            <div className="authDivider"><span /> <small>or log in with email</small> <span /></div>

            <form className="authForm" onSubmit={submitCredentials}>
              <label className="authField">
                <span>Email address</span>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </label>

              <label className="authField">
                <span>Password</span>
                <span className="authPasswordWrap">
                  <input
                    type={passwordVisible ? "text" : "password"}
                    name="password"
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="authReveal"
                    aria-label={passwordVisible ? "Hide password" : "Show password"}
                    onClick={() => setPasswordVisible((visible) => !visible)}
                  >
                    {passwordVisible ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </label>

              <div className="authFormMeta">
                <a href="/forgot-password">Forgot password?</a>
              </div>

              {error && <p className="authError" role="alert">{error}</p>}

              <button className="authSubmit" type="submit" disabled={pending !== null}>
                {pending === "credentials" ? "Logging in..." : "Log in"}
              </button>
            </form>

            <p className="authSignup">
              New to Finorra? <a href="/open-account">Open an account</a>
            </p>
          </div>
          <p className="authLegal">Your information is protected with secure, encrypted sign-in.</p>
        </div>
      </section>
    </main>
  );
}
