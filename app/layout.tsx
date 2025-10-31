import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Press_Start_2P, DM_Sans } from 'next/font/google';

const pressStart = Press_Start_2P({ subsets: ['latin'], weight: '400' });
const dmSans = DM_Sans({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Neon Vault | Retro Music Streaming',
  description: 'Offline-ready retro music streaming with synthwave vibes.',
  manifest: '/manifest.json'
};

export const viewport: Viewport = {
  themeColor: '#ff6ec7'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${pressStart.className} ${dmSans.className}`}>
      <body>
        {children}
      </body>
    </html>
  );
}
