"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import PhoneInput, { isPossiblePhoneNumber } from "react-phone-number-input";
import { useRouter } from "next/navigation";
import { getSession, signIn } from "next-auth/react";
import { getCountries, getStatesByShort } from "countrycitystatejson/countries";
import { getCities } from "countrycitystatejson/client";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LockKeyhole,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import PasswordFields from "@/components/password-fields";
import { getAge } from "@/lib/age";
import { meetsPasswordCriteria } from "@/lib/password-policy";
import "./page.css";

const steps = [
  { number: "01", title: "Create profile" },
  { number: "02", title: "Personal details" },
  { number: "03", title: "Add address" },
  { number: "04", title: "Verify identity" },
  { number: "05", title: "Review" },
];

const monthNames = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const initialForm = {
  email: "",
  phone: "",
  password: "",
  firstName: "",
  lastName: "",
  dob: "",
  citizenship: "United States",
  address: "",
  address2: "",
  country: "US",
  city: "",
  state: "",
  zip: "",
  ssn: "",
  idType: "Driver's license",
  idNumber: "",
  employment: "Employed",
  income: "",
  agree: false,
};

type FormData = typeof initialForm;

const locationCountries = getCountries().sort((first, second) =>
  (first.name ?? "").localeCompare(second.name ?? ""),
);

const legacyUsStateNames: Record<string, string> = {
  CA: "California",
  FL: "Florida",
  NY: "New York",
  TX: "Texas",
  WA: "Washington",
};

function parseDateOnly(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return undefined;
  }

  return date;
}

function formatDateOnly(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function OpenAccountPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date | null>(null);
  const [yearPickerOpen, setYearPickerOpen] = useState(false);
  const [today, setToday] = useState<Date | null>(null);
  const [form, setForm] = useState<FormData>(initialForm);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [googleProfile, setGoogleProfile] = useState<{ name: string; email: string } | null>(null);
  const [googleSignInPending, setGoogleSignInPending] = useState(false);
  const [googleSignInError, setGoogleSignInError] = useState("");
  const [cityOptions, setCityOptions] = useState<{ key: string; cities: string[] } | null>(null);
  const [cityLoadError, setCityLoadError] = useState("");
  const [emailVerificationRequired, setEmailVerificationRequired] = useState(true);

  async function handleGoogleSignIn() {
    setGoogleSignInPending(true);
    setGoogleSignInError("");

    try {
      await signIn("google", { redirectTo: "/open-account?welcome=google" });
    } catch (error) {
      console.error("Could not start Google sign-in", error);
      setGoogleSignInPending(false);
      setGoogleSignInError("Google sign-in couldn't be started. Please try again.");
    }
  }

  useEffect(() => {
    const saved = window.localStorage.getItem("finorra-registration-draft");
    let restoredForm = initialForm;

    if (saved) {
      try {
        const savedForm = { ...initialForm, ...JSON.parse(saved) } as FormData;
        const country = locationCountries.some(
          (option) => option.shortName === savedForm.country,
        )
          ? savedForm.country
          : initialForm.country;
        const availableStates = getStatesByShort(country) ?? [];
        const state = country === "US"
          ? legacyUsStateNames[savedForm.state] ?? savedForm.state
          : savedForm.state;
        const validState = availableStates.length === 0
          ? !savedForm.state
          : availableStates.includes(state);
        const savedPhone = savedForm.phone;
        const phoneDigits = savedPhone.replace(/\D/g, "");
        const phone = savedPhone.startsWith("+")
          ? savedPhone
          : phoneDigits.length === 10
            ? `+1${phoneDigits}`
            : phoneDigits.length === 11 && phoneDigits.startsWith("1")
              ? `+${phoneDigits}`
              : "";

        restoredForm = {
          ...savedForm,
          country,
          state: validState ? state : "",
          city: validState ? savedForm.city : "",
          phone,
        };
      } catch {
        window.localStorage.removeItem("finorra-registration-draft");
      }
    }

    const frameId = window.requestAnimationFrame(() => {
      setForm(restoredForm);
      setDraftLoaded(true);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, []);

  useEffect(() => {
    if (!draftLoaded) return;
    if (new URLSearchParams(window.location.search).get("welcome") !== "google") return;
    let active = true;

    getSession()
      .then((session) => {
        const email = session?.user?.email?.toLowerCase();
        if (!active || !email) return;

        const name = session?.user?.name?.trim() || "";
        const [firstName = "", ...lastNameParts] = name.split(/\s+/);
        setGoogleProfile({ name: name || email, email });
        setForm((current) => ({
          ...current,
          email,
          firstName: firstName || current.firstName,
          lastName: lastNameParts.join(" ") || current.lastName,
          password: "",
        }));
      })
      .catch((error: unknown) => {
        console.error("Could not load the signed-in profile", error);
      });

    return () => {
      active = false;
    };
  }, [draftLoaded]);

  const states = form.country ? getStatesByShort(form.country) ?? [] : [];
  const cityKey = form.country && form.state ? `${form.country}:${form.state}` : "";
  const cities = cityOptions?.key === cityKey ? cityOptions.cities : null;

  useEffect(() => {
    if (!form.country || !form.state) return;

    let active = true;
    const key = `${form.country}:${form.state}`;

    getCities(form.country, form.state)
      .then((result) => {
        if (active) {
          setCityOptions({
            key,
            cities: (result ?? []).sort((first, second) => first.localeCompare(second)),
          });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          console.error("Could not load city options", error);
          setCityLoadError("City options could not be loaded. Enter the city manually.");
        }
      });

    return () => {
      active = false;
    };
  }, [form.country, form.state]);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [accountNumber, setAccountNumber] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [passwordsMatch, setPasswordsMatch] = useState(false);
  const cardholderName = [form.firstName.trim(), form.lastName.trim()]
    .filter(Boolean)
    .join(" ");
  const countryName = locationCountries.find(
    (country) => country.shortName === form.country,
  )?.name ?? form.country;
  const applicantAge = today ? getAge(form.dob, today) : null;
  const selectedDob = form.dob ? parseDateOnly(form.dob) : undefined;
  const latestSelectableDate = today
    ? new Date(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
    : new Date(2099, 11, 31);
  const visibleCalendarMonth = calendarMonth ?? new Date(
    selectedDob?.getFullYear() ?? latestSelectableDate.getFullYear(),
    selectedDob?.getMonth() ?? latestSelectableDate.getMonth(),
    1,
  );
  const latestSelectableMonth = new Date(
    latestSelectableDate.getFullYear(),
    latestSelectableDate.getMonth(),
    1,
  );
  const calendarYears = today
    ? Array.from(
        { length: today.getUTCFullYear() - 1900 + 1 },
        (_, index) => today.getUTCFullYear() - index,
      )
    : [];

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => setToday(new Date()));
    return () => window.cancelAnimationFrame(frameId);
  }, []);

  useEffect(() => {
    if (draftLoaded && !submitted) {
      window.localStorage.setItem("finorra-registration-draft", JSON.stringify(form));
    }
  }, [draftLoaded, form, submitted]);

  const update = (field: keyof FormData, value: string | boolean) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: "" }));
  };

  const updateCountry = (country: string) => {
    setForm((current) => ({ ...current, country, state: "", city: "", zip: "" }));
    setErrors((current) => ({
      ...current,
      country: "",
      state: "",
      city: "",
      zip: "",
    }));
    setCityOptions(null);
    setCityLoadError("");
  };

  const updateState = (state: string) => {
    setForm((current) => ({ ...current, state, city: "" }));
    setErrors((current) => ({ ...current, state: "", city: "" }));
    setCityOptions(null);
    setCityLoadError("");
  };

  const validate = () => {
    const next: Record<string, string> = {};

    if (step === 0) {
      if (!googleProfile && !/^\S+@\S+\.\S+$/.test(form.email)) {
        next.email = "Enter a valid email address.";
      }
      if (!isPossiblePhoneNumber(form.phone)) next.phone = "Enter a valid phone number.";
      if (!googleProfile && !meetsPasswordCriteria(form.password)) {
        next.password = "Meet every password requirement before continuing.";
      }
      if (!googleProfile && !passwordsMatch) {
        next.confirmPassword = "Enter the same password in both fields to continue.";
      }
    }

    if (step === 1) {
      if (!form.firstName.trim()) next.firstName = "First name is required.";
      if (!form.lastName.trim()) next.lastName = "Last name is required.";
      if (!form.dob) next.dob = "Date of birth is required.";
      else if (applicantAge === null) next.dob = "Enter a valid date of birth.";
      else if (applicantAge < 18) {
        next.dob = `Age: ${applicantAge}. Applicants must be at least 18 years old.`;
      }
    }

    if (step === 2) {
      if (!form.address.trim()) next.address = "Street address is required.";
      if (!form.country) next.country = "Select a country.";
      if (!form.city.trim()) next.city = "City is required.";
      if (states.length > 0 && !form.state) next.state = "Select a state or province.";
      if (!form.zip.trim()) next.zip = "Postal code is required.";
    }

    if (step === 3) {
      if (!/^\d{9}$/.test(form.ssn)) next.ssn = "Enter a 9-digit Social Security number.";
      if (!form.idNumber.trim()) next.idNumber = "Identification number is required.";
      if (!form.income.trim()) next.income = "Annual income is required.";
    }

    if (step === 4 && !form.agree) {
      next.agree = "Accept the terms to submit your application.";
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const continueFlow = async () => {
    if (!validate()) return;
    if (step < steps.length - 1) {
      setStep((current) => current + 1);
      return;
    }

    setSubmitting(true);
    setSubmitError("");

    try {
      const response = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          ...(googleProfile ? { password: undefined } : {}),
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Registration could not be submitted.");
      }

      setEmailVerificationRequired(result.emailVerificationRequired !== false);
      setAccountNumber(typeof result.accountNumber === "string" ? result.accountNumber : "");
      setSubmitted(true);
      window.localStorage.removeItem("finorra-registration-draft");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Registration could not be submitted.");
    } finally {
      setSubmitting(false);
    }
  };

  const goBack = () => {
    setErrors({});
    if (step === 1) setPasswordsMatch(false);
    setStep((current) => Math.max(0, current - 1));
  };

  const exitFlow = () => {
    router.push("/home");
  };

  const headings = [
    googleProfile
      ? [`Welcome, ${form.firstName || googleProfile.name.split(/\s+/)[0]}!`, "Your Google account is connected. Let’s finish setting up your Finorra profile."]
      : ["Create your profile", "We’ll use these details to protect and personalize your account."],
    ["Tell us about yourself", "Enter your legal information exactly as it appears on your ID."],
    ["Add your address", "Tell us where you currently live."],
    ["Verify your information", "This information helps confirm your identity."],
    ["Review and submit", "Check your details before submitting the application."],
  ];

  if (submitted) {
    return (
      <main className="signupPage signupSuccessPage">
        <header className="signupTopbar">
          <a className="signupBrand" href="/home" aria-label="Finorra home">
            <Image className="signupBrandMark" src="/finora_assets/brand/finora-mark.svg" alt="" width={31} height={31} />
            <span>FINORRA</span>
          </a>
        </header>
        <section className="signupSuccessCard">
          <span className="signupSuccessIcon"><Check size={28} /></span>
          <p className="signupStepPill">APPLICATION RECEIVED</p>
          <h1>Thanks, {form.firstName || "there"}.</h1>
          {emailVerificationRequired ? (
            <p>We sent a verification link to <strong>{form.email}</strong>. Verify your email within 7 days to keep your account; unverified accounts are automatically deleted. Once verified, you can continue with Finorra.</p>
          ) : (
            <p>Your Google email <strong>{form.email}</strong> is already verified. Your application is safely submitted, and we’ll be in touch with the next steps.</p>
          )}
          {accountNumber && (
            <p><strong>Your account number:</strong> {accountNumber}</p>
          )}
          <button type="button" className="signupContinueButton" onClick={() => { setSubmitted(false); setAccountNumber(""); setStep(0); setPasswordsMatch(false); setForm(initialForm); }}>
            Start another application <ArrowRight size={17} />
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className={`signupPage ${step === 0 ? "signupFirstStepPage" : ""} ${step === 1 ? "signupPageWithCard" : ""} ${googleProfile ? "signupGoogleProfilePage" : ""}`}>
      <header className="signupTopbar">
        <a className="signupBrand" href="/home" aria-label="Finorra home">
          <Image className="signupBrandMark" src="/finora_assets/brand/finora-mark.svg" alt="" width={31} height={31} />
          <span>FINORRA</span>
        </a>
        <div className="signupTopbarRight">
          <span className="signupSecureLabel"><LockKeyhole size={14} /> Secure application</span>
          <a className="signupLoginLink" href="/login">Log in</a>
        </div>
      </header>

      <div className="signupShell">
        <aside className={`signupSidebar ${step === 1 ? "signupSidebarWithPreview" : ""}`} aria-label="Application progress">
          <div>
            <p className="signupEyebrow">PERSONAL CHECKING</p>
            <h1>Open your account.</h1>
            <p className="signupIntro">A straightforward application designed to take just a few minutes.</p>
          </div>

          {step === 1 && (
            <div className="signupNameCard" aria-hidden="true">
              <div className="signupNameCardTop">
                <strong>FINORRA</strong>
                <span>DEBIT</span>
              </div>
              <div className="signupNameCardChip" />
              <div className="signupNameCardNumber">•••• •••• •••• 4829</div>
              <div className="signupNameCardBottom">
                <div className="signupNameCardholder">
                  <span>CARDHOLDER</span>
                  <strong>{cardholderName || "YOUR NAME"}</strong>
                </div>
                <strong className="signupNameCardNetwork">VISA</strong>
              </div>
              <span className="signupNameCardNote">DEMO CARD</span>
            </div>
          )}

          <ol className="signupSteps">
            {steps.map((item, index) => (
              <li
                className={`signupStep ${index === step ? "signupActiveStep" : ""} ${index < step ? "signupCompleteStep" : ""}`}
                key={item.number}
                aria-current={index === step ? "step" : undefined}
              >
                <span className="signupStepMarker">{index < step ? <Check size={13} /> : item.number}</span>
                <span className="signupStepCopy">{item.title}</span>
              </li>
            ))}
          </ol>

          <div className="signupTrust">
            <div className="signupTrustIcon"><ShieldCheck size={19} /></div>
            <div><strong>Protected setup</strong><span>Your details stay encrypted.</span></div>
          </div>
        </aside>

        <section className={`signupCard ${step === 0 ? "signupFirstStepCard" : ""}`} aria-labelledby="profile-title">
          <div className="signupCardTop">
            <div><span className="signupStepPill">STEP {step + 1} OF 5</span><span className="signupTimeEstimate">About {5 - step * 1} min remaining</span></div>
            <button className="signupExit" type="button" onClick={exitFlow} aria-label="Exit application">Exit</button>
          </div>

          <div className="signupHeading">
            <span className="signupHeadingIcon"><UserRound size={20} /></span>
            <div><h2 id="profile-title">{headings[step][0]}</h2><p>{headings[step][1]}</p></div>
          </div>

          {step === 0 && (
            <div className="signupFields">
              {googleProfile ? (
                <div className="signupGoogleWelcome">
                  <span className="signupGoogleAvatar" aria-hidden="true">
                    {form.firstName.charAt(0).toUpperCase() || googleProfile.name.charAt(0).toUpperCase()}
                  </span>
                  <div className="signupGoogleWelcomeCopy">
                    <strong>{googleProfile.name}</strong>
                    <span><Check size={14} /> Google account connected</span>
                  </div>
                  <span className="signupGoogleEmail">{googleProfile.email}</span>
                </div>
              ) : (
                <>
                  <button className="signupGoogleButton" type="button" onClick={handleGoogleSignIn} disabled={googleSignInPending} aria-busy={googleSignInPending}>
                    <span className="signupGoogleMark" aria-hidden="true">G</span> {googleSignInPending ? "Connecting to Google..." : "Continue with Google"} <ArrowRight size={16} />
                  </button>
                  {googleSignInError && <small className="signupError" role="alert">{googleSignInError}</small>}
                  <div className="signupDivider"><span /><small>or use email</small><span /></div>
                  <label className="signupField"><span>Email address</span><input value={form.email} onChange={(event) => update("email", event.target.value)} type="email" placeholder="you@example.com" autoComplete="email" />{errors.email && <small className="signupError">{errors.email}</small>}</label>
                </>
              )}
              <div className="signupField">
                <label htmlFor="signup-phone">Mobile number</label>
                <PhoneInput
                  id="signup-phone"
                  className={errors.phone ? "signupPhoneField signupPhoneInvalid" : "signupPhoneField"}
                  defaultCountry="US"
                  international
                  value={form.phone || undefined}
                  onChange={(value) => update("phone", value || "")}
                  autoComplete="tel"
                  aria-label="Mobile number"
                />
                {errors.phone && <small className="signupError">{errors.phone}</small>}
              </div>
              {!googleProfile && (
                <div className="signupPasswordRow">
                  <PasswordFields
                    password={form.password}
                    passwordError={errors.password}
                    confirmationError={errors.confirmPassword}
                    onPasswordChange={(password) => update("password", password)}
                    onConfirmationChange={(matches) => {
                      setPasswordsMatch(matches);
                      setErrors((current) => ({ ...current, confirmPassword: "" }));
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {step === 1 && (
            <div className="signupFields">
              <div className="signupFieldRow">
                <label className="signupField"><span>First name</span><input value={form.firstName} onChange={(event) => update("firstName", event.target.value)} placeholder="Jordan" autoComplete="given-name" />{errors.firstName && <small className="signupError">{errors.firstName}</small>}</label>
                <label className="signupField"><span>Last name</span><input value={form.lastName} onChange={(event) => update("lastName", event.target.value)} placeholder="Lee" autoComplete="family-name" />{errors.lastName && <small className="signupError">{errors.lastName}</small>}</label>
              </div>
              <div className="signupField">
                <span id="dob-label">Date of birth</span>
                <Popover
                  open={datePickerOpen}
                  onOpenChange={(open) => {
                    if (open) {
                      setCalendarMonth(new Date(
                        selectedDob?.getFullYear() ?? latestSelectableDate.getFullYear(),
                        selectedDob?.getMonth() ?? latestSelectableDate.getMonth(),
                        1,
                      ));
                      setYearPickerOpen(false);
                    }
                    setDatePickerOpen(open);
                  }}
                >
                  <PopoverTrigger
                    className="signupDateTrigger"
                    type="button"
                    aria-labelledby="dob-label"
                    aria-invalid={Boolean(errors.dob)}
                  >
                    <CalendarDays size={17} />
                    {selectedDob
                      ? new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(selectedDob)
                      : "Select your date of birth"}
                  </PopoverTrigger>
                  <PopoverContent align="start" className="signupDatePopover">
                    <div className="signupCalendarToolbar">
                      <button
                        className="signupCalendarNavButton"
                        type="button"
                        aria-label="Previous month"
                        disabled={visibleCalendarMonth.getFullYear() === 1900 && visibleCalendarMonth.getMonth() === 0}
                        onClick={() => setCalendarMonth(new Date(visibleCalendarMonth.getFullYear(), visibleCalendarMonth.getMonth() - 1, 1))}
                      >
                        <ChevronLeft size={17} />
                      </button>
                      <select
                        className="signupCalendarMonth"
                        aria-label="Choose month"
                        value={visibleCalendarMonth.getMonth()}
                        onChange={(event) => setCalendarMonth(new Date(visibleCalendarMonth.getFullYear(), Number(event.target.value), 1))}
                      >
                        {monthNames.map((monthName, index) => (
                          <option key={monthName} value={index}>{monthName}</option>
                        ))}
                      </select>
                      <button
                        className="signupCalendarYearButton"
                        type="button"
                        aria-label="Choose year"
                        aria-expanded={yearPickerOpen}
                        onClick={() => setYearPickerOpen((open) => !open)}
                      >
                        {visibleCalendarMonth.getFullYear()}
                        <ChevronDown size={15} />
                      </button>
                      <button
                        className="signupCalendarNavButton"
                        type="button"
                        aria-label="Next month"
                        disabled={visibleCalendarMonth.getFullYear() === latestSelectableMonth.getFullYear() && visibleCalendarMonth.getMonth() >= latestSelectableMonth.getMonth()}
                        onClick={() => setCalendarMonth(new Date(visibleCalendarMonth.getFullYear(), visibleCalendarMonth.getMonth() + 1, 1))}
                      >
                        <ChevronRight size={17} />
                      </button>
                    </div>
                    <div className="signupCalendarBody">
                      {yearPickerOpen ? (
                        <div className="signupYearGrid" role="listbox" aria-label="Select a year">
                          {calendarYears.map((year) => (
                            <button
                              key={year}
                              type="button"
                              role="option"
                              aria-selected={year === visibleCalendarMonth.getFullYear()}
                              className={year === visibleCalendarMonth.getFullYear() ? "signupYearOption signupSelectedYear" : "signupYearOption"}
                              onClick={() => {
                                setCalendarMonth(new Date(year, visibleCalendarMonth.getMonth(), 1));
                                setYearPickerOpen(false);
                              }}
                            >
                              {year}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <Calendar
                          mode="single"
                          captionLayout="label"
                          hideNavigation
                          className="signupCalendar"
                          classNames={{ month_caption: "signupCalendarHiddenCaption" }}
                          startMonth={new Date(1900, 0, 1)}
                          endMonth={latestSelectableDate}
                          month={visibleCalendarMonth}
                          selected={selectedDob}
                          disabled={{ after: latestSelectableDate }}
                          onMonthChange={setCalendarMonth}
                          onSelect={(date) => {
                            if (!date) return;
                            update("dob", formatDateOnly(date));
                            setDatePickerOpen(false);
                          }}
                        />
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
                {form.dob && (
                  <small
                    className={applicantAge !== null && applicantAge >= 18 ? "signupAge" : "signupError"}
                    aria-live="polite"
                  >
                    {errors.dob ||
                      (applicantAge === null
                        ? "Enter a valid date of birth."
                        : applicantAge < 18
                          ? `Age: ${applicantAge}. Applicants must be at least 18 years old.`
                          : `Age: ${applicantAge}`)}
                  </small>
                )}
                {errors.dob && !form.dob && <small className="signupError">{errors.dob}</small>}
              </div>
              <label className="signupField"><span>Citizenship</span><select value={form.citizenship} onChange={(event) => update("citizenship", event.target.value)}><option>United States</option><option>Canada</option><option>United Kingdom</option><option>Other</option></select></label>
            </div>
          )}

          {step === 2 && (
            <div className="signupFields">
              <label className="signupField"><span>Street address</span><input value={form.address} onChange={(event) => update("address", event.target.value)} placeholder="123 Main Street" autoComplete="street-address" />{errors.address && <small className="signupError">{errors.address}</small>}</label>
              <label className="signupField"><span>Apartment, suite, etc. <i>Optional</i></span><input value={form.address2} onChange={(event) => update("address2", event.target.value)} placeholder="Apt 4B" /></label>
              <label className="signupField">
                <span>Country</span>
                <select value={form.country} onChange={(event) => updateCountry(event.target.value)} autoComplete="country">
                  <option value="">Select a country</option>
                  {locationCountries.map((country) => (
                    <option key={country.shortName} value={country.shortName}>
                      {country.name}
                    </option>
                  ))}
                </select>
                {errors.country && <small className="signupError">{errors.country}</small>}
              </label>
              <div className="signupFieldRow signupAddressRow">
                <label className="signupField">
                  <span>State / province</span>
                  <select
                    value={form.state}
                    onChange={(event) => updateState(event.target.value)}
                    disabled={!form.country || states.length === 0}
                    autoComplete="address-level1"
                  >
                    <option value="">{states.length ? "Select a state" : "Not required"}</option>
                    {states.map((state) => <option key={state} value={state}>{state}</option>)}
                  </select>
                  {errors.state && <small className="signupError">{errors.state}</small>}
                </label>
                <label className="signupField">
                  <span>City</span>
                  {states.length === 0 || cities?.length === 0 || cityLoadError ? (
                    <input
                      value={form.city}
                      onChange={(event) => update("city", event.target.value)}
                      placeholder="Enter your city"
                      autoComplete="address-level2"
                    />
                  ) : (
                    <select
                      value={form.city}
                      onChange={(event) => update("city", event.target.value)}
                      disabled={!form.state || cities === null}
                      autoComplete="address-level2"
                    >
                      <option value="">
                        {!form.state ? "Select a state first" : cities === null ? "Loading cities..." : "Select a city"}
                      </option>
                      {cities?.map((city, index) => (
                        <option key={`${city}-${index}`} value={city}>{city}</option>
                      ))}
                    </select>
                  )}
                  {cityLoadError && <small className="signupError" role="status">{cityLoadError}</small>}
                  {errors.city && <small className="signupError">{errors.city}</small>}
                </label>
                <label className="signupField"><span>Postal code</span><input value={form.zip} onChange={(event) => update("zip", event.target.value)} maxLength={20} placeholder="Postal code" autoComplete="postal-code" />{errors.zip && <small className="signupError">{errors.zip}</small>}</label>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="signupFields">
              <label className="signupField"><span>Social Security number</span><input value={form.ssn} onChange={(event) => update("ssn", event.target.value.replace(/\D/g, "").slice(0, 9))} type="password" inputMode="numeric" placeholder="000-00-0000" /><small>Use this demo with sample numbers only.</small>{errors.ssn && <small className="signupError">{errors.ssn}</small>}</label>
              <div className="signupFieldRow">
                <label className="signupField"><span>ID type</span><select value={form.idType} onChange={(event) => update("idType", event.target.value)}><option>Driver&apos;s license</option><option>State ID</option><option>Passport</option></select></label>
                <label className="signupField"><span>ID number</span><input value={form.idNumber} onChange={(event) => update("idNumber", event.target.value)} placeholder="D12345678" />{errors.idNumber && <small className="signupError">{errors.idNumber}</small>}</label>
              </div>
              <div className="signupFieldRow">
                <label className="signupField"><span>Employment</span><select value={form.employment} onChange={(event) => update("employment", event.target.value)}><option>Employed</option><option>Self-employed</option><option>Student</option><option>Retired</option><option>Not employed</option></select></label>
                <label className="signupField"><span>Annual income</span><input value={form.income} onChange={(event) => update("income", event.target.value)} inputMode="decimal" placeholder="$65,000" />{errors.income && <small className="signupError">{errors.income}</small>}</label>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="signupReview">
              <div className="signupReviewSection"><div><span>Profile</span><button type="button" onClick={() => { setPasswordsMatch(false); setStep(0); }}>Edit</button></div><p>{form.email}<br />{form.phone}</p></div>
              <div className="signupReviewSection"><div><span>Personal</span><button type="button" onClick={() => setStep(1)}>Edit</button></div><p>{form.firstName} {form.lastName}<br />{form.dob}</p></div>
              <div className="signupReviewSection"><div><span>Address</span><button type="button" onClick={() => setStep(2)}>Edit</button></div><p>{form.address}{form.address2 ? `, ${form.address2}` : ""}<br />{form.city}{form.state ? `, ${form.state}` : ""} {form.zip}<br />{countryName}</p></div>
              <div className="signupReviewSection"><div><span>Identity</span><button type="button" onClick={() => setStep(3)}>Edit</button></div><p>{form.idType}: {form.idNumber}<br />Annual income: {form.income}</p></div>
              <label className="signupAgreement"><input type="checkbox" checked={form.agree} onChange={(event) => update("agree", event.target.checked)} /><span>I certify that this information is accurate and agree to Finorra’s account terms and privacy notice.</span></label>
              {errors.agree && <small className="signupError">{errors.agree}</small>}
              {submitError && <small className="signupError" role="alert">{submitError}</small>}
            </div>
          )}

          <div className="signupActions signupActionRow">
            {step > 0 && <button className="signupBackButton" type="button" onClick={goBack}><ArrowLeft size={17} /> Back</button>}
            <button className="signupContinueButton" type="button" onClick={continueFlow} disabled={submitting}>{submitting ? "Submitting..." : step === 4 ? "Submit application" : googleProfile && step === 0 ? "Continue your registration" : "Continue"} <ArrowRight size={17} /></button>
          </div>

          {step < 4 && <p className="signupTerms">By continuing, you agree to Finorra&apos;s account terms and privacy notice.</p>}
        </section>
      </div>
    </main>
  );
}
