import Image from "next/image";

export default function Footer() {
  return (
    <footer className="footer" id="company">
      <div className="footerInner">
        <div className="footerBrand">
          <a className="footerLogo" href="/home" aria-label="Finorra home">
            <Image
              src="/finora_assets/brand/finora-mark.svg"
              alt=""
              width={38}
              height={38}
            />
            <span>FINORA</span>
          </a>
          <p>Modern banking, built around the way you live.</p>
          <div className="socialLinks" aria-label="Social media">
            <a href="#instagram" aria-label="Instagram">ig</a>
            <a href="#linkedin" aria-label="LinkedIn">in</a>
            <a href="#facebook" aria-label="Facebook">f</a>
          </div>
        </div>

        <div className="footerLinks">
          <div>
            <h3>Banking</h3>
            <a href="#personal">Checking</a>
            <a href="#personal">Savings</a>
            <a href="#business">Business</a>
          </div>
          <div>
            <h3>Company</h3>
            <a href="#company">About</a>
            <a href="#insights">Careers</a>
            <a href="#insights">Journal</a>
          </div>
          <div>
            <h3>Support</h3>
            <a href="#support">Help center</a>
            <a href="#support">Security</a>
            <a href="#support">Contact</a>
          </div>
        </div>
      </div>
      <div className="footerBottom">
        <span>© 2026 Finorra Bank. All rights reserved.</span>
        <div>
          <a href="#privacy">Privacy</a>
          <a href="#terms">Terms</a>
        </div>
      </div>
    </footer>
  );
}