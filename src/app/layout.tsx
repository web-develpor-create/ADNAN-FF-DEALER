import type { Metadata, Viewport } from 'next';
import './globals.css';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import WhatsAppButton from '@/components/WhatsAppButton';
import { getSettings } from '@/lib/settings';

// The whole app reads live data (session, listings, chat) — render dynamically.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: {
    default: 'ADNAN FF DEALER — Buy & Sell Free Fire IDs',
    template: '%s | ADNAN FF DEALER'
  },
  description:
    'Pakistan’s trusted Free Fire ID marketplace. Buy and sell Free Fire accounts with real screenshots, transparent PKR prices and safe deals through direct admin chat.',
  keywords: [
    'free fire id',
    'buy free fire account',
    'sell free fire account',
    'free fire id pakistan',
    'ff id marketplace'
  ],
  robots: { index: true, follow: true }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#040612'
};

/** Runs before paint: applies the saved theme with zero flash of wrong colors. */
const themeInit = `(() => {
  try {
    const t = localStorage.getItem('afd-theme') || 'midnight';
    document.documentElement.dataset.theme = t;
  } catch {}
})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let siteName = 'ADNAN FF DEALER';
  let whatsapp = '923000000000';
  let contactEmail = 'support@adnanffdealer.com';
  let jazzcash = '';
  let easypaisa = '';
  let holderName = '';

  try {
    const settings = await getSettings();
    siteName = settings.site_name;
    whatsapp = settings.whatsapp_number;
    contactEmail = settings.contact_email;
    jazzcash = settings.jazzcash_number;
    easypaisa = settings.easypaisa_number;
    holderName = settings.account_holder_name;
  } catch {
    // Database not reachable yet — render with safe defaults instead of crashing
  }

  return (
    <html lang="en" data-theme="midnight" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Sora:wght@600;700;800&family=Exo+2:ital,wght@1,600;1,700;1,800;1,900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="flex min-h-screen flex-col">
        <Navbar />
        <main className="flex-1">{children}</main>
        <Footer
          siteName={siteName}
          contactEmail={contactEmail}
          jazzcashNumber={jazzcash}
          easypaisaNumber={easypaisa}
          accountHolderName={holderName}
        />
        <WhatsAppButton number={whatsapp} />
      </body>
    </html>
  );
}
