import Footer from "@/components/footer";
import Header from "@/components/header";
import SupportChatWidget from "@/components/support-chat-widget";
import "./home/page.css";

export default function Layout({ children }: LayoutProps<"/">) {
  return (
    <div className="siteShell">
      <Header />
      {children}
      <Footer />
      <SupportChatWidget />
    </div>
  );
}