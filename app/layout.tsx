import type { Metadata } from "next";
import { Manrope } from "next/font/google";
import ThemeProvider from "@/components/theme-provider";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Finorra | Modern Banking",
  description: "Modern checking, savings, and business banking built for real life.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${manrope.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              '(function(){try{var t=localStorage.getItem("finorra-theme");var theme=t==="light"?"light":"dark";document.documentElement.dataset.theme=theme;document.documentElement.classList.toggle("dark",theme==="dark")}catch(error){console.error("Could not read the saved theme preference.",error)}})()',
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
