import { brand } from "@snapglint/shared";
import type { Metadata } from "next";
import { Fraunces, Noto_Nastaliq_Urdu, Outfit } from "next/font/google";
import { Providers } from "@/components/providers";
import { Shell } from "@/components/shell";
import "./globals.css";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces" });
const nastaliq = Noto_Nastaliq_Urdu({ subsets: ["arabic"], weight: ["400", "700"], variable: "--font-nastaliq" });

export const metadata: Metadata = {
  title: brand.name,
  description: brand.tagline.en,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${outfit.variable} ${fraunces.variable} ${nastaliq.variable}`}>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var l=localStorage.getItem('snapglint.lang');var t=localStorage.getItem('snapglint.theme');if(l==='ur'){document.documentElement.lang='ur';document.documentElement.dir='rtl';}if(t==='light')document.documentElement.classList.add('light');}catch(e){}`,
          }}
        />
      </head>
      <body>
        <Providers>
          <Shell>{children}</Shell>
        </Providers>
      </body>
    </html>
  );
}
