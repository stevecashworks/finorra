import Footer from "@/components/footer";
import Header from "@/components/header";
import "./home/page.module.css";

export  default function Layout({children}:LayoutProps<"/">){
return (
    <div className="siteShell">
        <Header/>
        {children}
        <Footer/>
    </div>
)
}