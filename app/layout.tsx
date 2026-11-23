import type { Metadata } from 'next';
import Script from 'next/script';
import './globals.css';
export const metadata: Metadata = { title: 'Vault — Your medical school, organised', description: 'A learning and collaboration space for medical students.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body><Script id="vault-theme-bootstrap" strategy="beforeInteractive">{`(function(){try{var saved=localStorage.getItem('vault-theme');var preference=(saved==='light'||saved==='dark')?saved:'system';var dark=preference==='dark'||(preference==='system'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);var theme=dark?'dark':'light';document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme;}catch(e){document.documentElement.dataset.theme='light';document.documentElement.style.colorScheme='light';}})();`}</Script>{children}</body></html>; }
