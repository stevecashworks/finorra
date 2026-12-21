"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import RevealSection from "@/components/reveal-section";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  CreditCard,
  Globe2,
  HeartHandshake,
  Landmark,
  LockKeyhole,
  Quote,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
  WalletCards,
} from "lucide-react";
export default function HomePage() {
  const [balance, setBalance] = useState(24860.42);
  const savingsData = [
    { month: "Jan", savings: 8200 },
    { month: "Feb", savings: 9200 },
    { month: "Mar", savings: 10800 },
    { month: "Apr", savings: 10400 },
    { month: "May", savings: 13700 },
    { month: "Jun", savings: 15100 },
    { month: "Jul", savings: 18420 },
  ];

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setBalance(24860.42);
      return;
    }

    const delay = 900;
    const duration = 2800;
    let frameId = 0;
    let startTime = 0;

    const delayId = window.setTimeout(() => {
      setBalance(0);

      const animate = (time: number) => {
        if (!startTime) startTime = time;
        const progress = Math.min((time - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 4);
        setBalance(24860.42 * eased);

        if (progress < 1) frameId = window.requestAnimationFrame(animate);
      };

      frameId = window.requestAnimationFrame(animate);
    }, delay);

    return () => {
      window.clearTimeout(delayId);
      window.cancelAnimationFrame(frameId);
    };
  }, []);

  return (
    <main>
      <section className="hero">
        <video autoPlay muted loop playsInline className="heroVideo">
          <source src="/finora_assets/backgrounds/herovid.mp4" type="video/mp4" />
        </video>
        <div className="heroShade" />

        <div className="heroContent">
          <div className="eyebrow">
            <Sparkles size={15} />
            Banking that moves with you
          </div>
          <h1>
            Make more of
            <br />
            <span >your money.</span>
          </h1>
          <p className="heroCopy">
            One beautifully simple account for spending, saving, and building
            the future you want.
          </p>
          <div className="heroActions">
            <a className="primaryCta" href="/open-account">
              Open an account
              <ArrowRight size={18} />
            </a>
            <a className="secondaryCta" href="#personal">
              Explore banking
            </a>
          </div>
          <div className="heroProof">
            <div>
              <ShieldCheck size={20} />
              <span>FDIC insured</span>
            </div>
            <div>
              <BadgeCheck size={20} />
              <span>No monthly fees</span>
            </div>
          </div>
        </div>

        <div className="heroCard">
          <div className="balanceLabel">
            <span>Available balance</span>
            <span className="liveBadge">Live</span>
          </div>
          <strong>
            {new Intl.NumberFormat("en-US", {
              style: "currency",
              currency: "USD",
              minimumFractionDigits: 2,
            }).format(balance)}
          </strong>
          <div className="cardActions">
            <button aria-label="Send money"><ArrowRight size={18} /> Send</button>
            <button aria-label="Add money"><WalletCards size={18} /> Add</button>
            <button aria-label="View card"><CreditCard size={18} /> Card</button>
          </div>
        </div>
      </section>

      <RevealSection className="featureStrip" id="personal">
        <article>
          <span className="featureIcon"><WalletCards size={22} /></span>
          <div>
            <h2>Everyday checking</h2>
            <p>Get paid up to two days early.</p>
          </div>
          <ArrowRight size={18} />
        </article>
        <article>
          <span className="featureIcon"><Landmark size={22} /></span>
          <div>
            <h2>High-yield savings</h2>
            <p>Make your goals earn more.</p>
          </div>
          <ArrowRight size={18} />
        </article>
        <article id="business">
          <span className="featureIcon"><Building2 size={22} /></span>
          <div>
            <h2>Business banking</h2>
            <p>Built to help you grow.</p>
          </div>
          <ArrowRight size={18} />
        </article>
      </RevealSection>

      <RevealSection className="savingsSection" id="insights">
        <div className="savingsCopy">
          <span className="sectionLabel">SMART SAVINGS</span>
          <h2>Turn small habits into real progress.</h2>
          <p>
            Set a goal, automate your contributions, and watch your savings
            grow with competitive rates and no hidden fees.
          </p>
          <a href="/open-account">
            Start saving <ArrowRight size={18} />
          </a>
        </div>
        <div className="savingsVisual">
          <div className="chartWidget">
            <div className="chartHeader">
              <div>
                <span>Goal balance</span>
                <strong>$18,420</strong>
              </div>
              <span className="chartGrowth">+12.8%</span>
            </div>
            <div className="chartCanvas" role="img" aria-label="Savings growth from January to July">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={savingsData} margin={{ top: 12, right: 4, left: -24, bottom: 0 }}>
                  <defs>
                    <linearGradient id="savingsFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2aa884" stopOpacity={0.32} />
                      <stop offset="100%" stopColor="#2aa884" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--app-chart-grid)" strokeDasharray="3 6" />
                  <XAxis
                    dataKey="month"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "var(--app-subtle)", fontSize: 11 }}
                    dy={8}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "var(--app-subtle)", fontSize: 10 }}
                    tickFormatter={(value) => `$${value / 1000}k`}
                    domain={[6000, 20000]}
                  />
                  <Tooltip
                    cursor={{ stroke: "#0b7a5b", strokeDasharray: "3 3" }}
                    formatter={(value) => [`$${Number(value).toLocaleString()}`, "Saved"]}
                    contentStyle={{
                      border: "1px solid var(--app-border)",
                      borderRadius: "12px",
                      backgroundColor: "var(--app-surface)",
                      color: "var(--app-foreground)",
                      boxShadow: "0 12px 30px rgba(16,27,45,.10)",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="savings"
                    stroke="#0b7a5b"
                    strokeWidth={3}
                    fill="url(#savingsFill)"
                    activeDot={{ r: 5, fill: "#b8f36b", stroke: "#0b7a5b", strokeWidth: 3 }}
                    animationDuration={2200}
                    animationEasing="ease-out"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </RevealSection>

      <RevealSection className="lifeSection" id="life">
        <div className="lifePhoto">
          <Image
            src="/finora_assets/backgrounds/customer-banking.jpg"
            alt="A customer using a phone for everyday banking"
            fill
            sizes="(max-width: 900px) 90vw, 520px"
          />
          <div className="lifePhotoTag">
            <BadgeCheck size={18} />
            <span><strong>Protected in real time</strong>Fraud alerts, 24/7</span>
          </div>
        </div>
        <div className="lifeCopy">
          <span className="sectionLabel">BANKING THAT FITS</span>
          <h2>One account.<br />More everyday control.</h2>
          <p>
            From coffee runs to rent, stay close to every dollar with clear
            insights and controls that work wherever life takes you.
          </p>
          <div className="lifeGrid">
            <article>
              <Globe2 size={20} />
              <div><strong>2,000+ ATMs</strong><span>Fee-free access nationwide</span></div>
            </article>
            <article>
              <TrendingUp size={20} />
              <div><strong>Instant insights</strong><span>Know what changed, right away</span></div>
            </article>
          </div>
          <a href="/open-account">
            Explore everyday banking <ArrowRight size={18} />
          </a>
        </div>
      </RevealSection>

      <RevealSection className="missionSection" id="about">
        <div className="missionHeading">
          <span className="sectionLabel">ABOUT FINORRA</span>
          <h2>Money should feel <em>clear.</em></h2>
        </div>
        <div className="missionCopy">
          <HeartHandshake size={32} />
          <p>
            Our mission is to make powerful financial tools accessible,
            understandable, and human—so every person and business can make
            confident decisions about their future.
          </p>
          <a href="#company">Discover our story <ArrowRight size={18} /></a>
        </div>
      </RevealSection>

      <RevealSection className="valuesSection" aria-label="Finorra values">
        <article>
          <span><ShieldCheck size={24} /></span>
          <h3>Trust first</h3>
          <p>Security, transparency, and real support in every interaction.</p>
        </article>
        <article>
          <span><Globe2 size={24} /></span>
          <h3>Built for access</h3>
          <p>Simple tools designed to work for more people, everywhere.</p>
        </article>
        <article>
          <span><TrendingUp size={24} /></span>
          <h3>Progress together</h3>
          <p>We measure success by the milestones our customers reach.</p>
        </article>
      </RevealSection>

      <RevealSection className="achievementSection" id="achievements">
        <div className="achievementIntro">
          <span className="sectionLabel">OUR ACHIEVEMENTS</span>
          <h2>Built on progress.<br />Driven by people.</h2>
        </div>
        <div className="achievementGrid">
          <article>
            <strong>2M+</strong>
            <span>customers moving forward</span>
          </article>
          <article>
            <strong>$4B+</strong>
            <span>saved across Finorra accounts</span>
          </article>
          <article>
            <strong>48</strong>
            <span>states with local support</span>
          </article>
          <article>
            <strong>4.9</strong>
            <span>average app rating</span>
          </article>
        </div>
      </RevealSection>

      <RevealSection className="testimonialsSection" id="stories">
        <div className="testimonialsHeading">
          <div>
            <span className="sectionLabel">CUSTOMER STORIES</span>
            <h2>Good money days,<br />in their own words.</h2>
          </div>
          <p>Sample testimonials for this Finorra concept.</p>
        </div>
        <div className="testimonialGrid">
          <article className="testimonialCard">
            <Quote className="testimonialQuoteIcon" size={28} />
            <div className="testimonialStars" aria-label="5 out of 5 stars">
              {Array.from({ length: 5 }, (_, index) => <Star key={index} size={15} fill="currentColor" />)}
            </div>
            <blockquote>
              “I finally feel like I know where my money is going—and I’m
              actually making progress on the things I care about.”
            </blockquote>
            <div className="testimonialPerson">
              <Image
                className="testimonialAvatar"
                src="/finora_assets/testimonials/jamie.jpg"
                alt="Jamie"
                width={48}
                height={48}
              />
              <div><strong>Jamie M.</strong><small>Everyday banking · sample story</small></div>
            </div>
          </article>
          <article className="testimonialCard testimonialCardFeatured">
            <Quote className="testimonialQuoteIcon" size={28} />
            <div className="testimonialStars" aria-label="5 out of 5 stars">
              {Array.from({ length: 5 }, (_, index) => <Star key={index} size={15} fill="currentColor" />)}
            </div>
            <blockquote>
              “Setting up automatic savings took minutes. Now my goals feel
              less like someday and more like a plan.”
            </blockquote>
            <div className="testimonialPerson">
              <Image
                className="testimonialAvatar"
                src="/finora_assets/testimonials/alex.jpg"
                alt="Alex"
                width={48}
                height={48}
              />
              <div><strong>Alex R.</strong><small>Savings customer · sample story</small></div>
            </div>
          </article>
          <article className="testimonialCard">
            <Quote className="testimonialQuoteIcon" size={28} />
            <div className="testimonialStars" aria-label="5 out of 5 stars">
              {Array.from({ length: 5 }, (_, index) => <Star key={index} size={15} fill="currentColor" />)}
            </div>
            <blockquote>
              “My business finances used to be scattered. Having everything
              together gives me more time to focus on the work.”
            </blockquote>
            <div className="testimonialPerson">
              <Image
                className="testimonialAvatar"
                src="/finora_assets/testimonials/taylor.jpg"
                alt="Taylor"
                width={48}
                height={48}
              />
              <div><strong>Taylor K.</strong><small>Small business · sample story</small></div>
            </div>
          </article>
        </div>
      </RevealSection>

      <RevealSection className="cardSection" id="open-account">
        <div className="cardVisual">
          <Image
            src="/finora_assets/cards/finora-debit-card.svg"
            alt="Finorra debit card"
            fill
            sizes="(max-width: 900px) 90vw, 650px"
          />
        </div>
        <div className="cardCopy">
          <span className="sectionLabel">THE FINORRA CARD</span>
          <h2>A card that keeps up.</h2>
          <p>
            Tap, swipe, or pay from your phone. Get instant notifications,
            useful controls, and protection wherever you go.
          </p>
          <ul>
            <li><LockKeyhole size={18} /> Lock or unlock in one tap</li>
            <li><ShieldCheck size={18} /> Fraud monitoring around the clock</li>
            <li><CreditCard size={18} /> Virtual and physical cards</li>
          </ul>
          <a className="darkCta" href="/open-account">
            Get your card <ArrowRight size={18} />
          </a>
        </div>
      </RevealSection>

      <RevealSection className="faqSection" id="faq">
        <div className="faqHeading">
          <span className="sectionLabel">QUESTIONS & ANSWERS</span>
          <h2>Helpful answers,<br />without the jargon.</h2>
          <p>
            Learn how Finorra can simplify everyday banking and where
            responsible AI could make the experience even more useful.
          </p>
        </div>
        <Accordion defaultValue={["faq-ai"]} className="faqAccordion">
          <AccordionItem value="faq-ai" className="faqItem">
            <AccordionTrigger className="faqTrigger">
              How could AI improve Finorra?
            </AccordionTrigger>
            <AccordionContent className="faqContent">
              AI could turn account activity into useful, personalized insights:
              explain spending patterns, forecast upcoming cash flow, suggest
              achievable savings plans, and surface the right support before a
              user needs to search for it.
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="faq-spending" className="faqItem">
            <AccordionTrigger className="faqTrigger">
              Can AI help me understand my spending?
            </AccordionTrigger>
            <AccordionContent className="faqContent">
              Yes. It can categorize transactions, identify recurring charges,
              highlight unusual changes, and give a plain-language summary of
              what changed in a budget or account.
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="faq-fraud" className="faqItem">
            <AccordionTrigger className="faqTrigger">
              How could AI make banking safer?
            </AccordionTrigger>
            <AccordionContent className="faqContent">
              AI models can detect suspicious activity, adapt fraud alerts to
              normal customer behavior, and help verify payments in real time.
              Important decisions would remain secured with clear human support
              and appropriate safeguards.
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="faq-support" className="faqItem">
            <AccordionTrigger className="faqTrigger">
              How would AI support customers?
            </AccordionTrigger>
            <AccordionContent className="faqContent">
              A secure AI assistant could answer account questions, guide users
              through card controls or transfers, summarize statements, and route
              complex cases to a specialist with the relevant context.
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="faq-business" className="faqItem">
            <AccordionTrigger className="faqTrigger">
              What AI tools could help business customers?
            </AccordionTrigger>
            <AccordionContent className="faqContent">
              Small businesses could benefit from invoice reminders, cash-flow
              forecasts, expense summaries, tax-document preparation, and
              automated bookkeeping review that is easy to audit.
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </RevealSection>

      <RevealSection className="finalCta">
        <div>
          <span>Ready when you are.</span>
          <h2>Move your money forward.</h2>
        </div>
        <a href="/open-account">
          Open an account <ArrowRight size={18} />
        </a>
      </RevealSection>
    </main>
  );
}