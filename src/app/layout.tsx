import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import '@fontsource-variable/noto-sans-tamil';
import './fonts.css';
import './globals.css';
import { Header } from '@/components/Header';
import { type Lang, LANGS } from '@/lib/ai/schema';
import { LanguageProvider } from '@/lib/i18n';
import { currentUser } from '@/server/auth';
import { env, hasAccounts, hasAi } from '@/server/env';

const title = 'Niwahana: plan a home in stages';
const description = 'Plan a house your family can live in now and grow later. Tell your story in Sinhala, Tamil or English, compare every building order, and walk inside each stage in 3D.';
export async function generateMetadata(): Promise<Metadata> {
  return { metadataBase: new URL(env.url), title: { default: title, template: '%s | Niwahana' }, description, applicationName: 'Niwahana', openGraph: { title, description, type: 'website', images: ['/og.png'] }, twitter: { card: 'summary_large_image' } };
}
export const viewport: Viewport = { themeColor: '#183e6f', width: 'device-width', initialScale: 1 };

/** A saved choice wins. Otherwise the browser's first Sinhala, Tamil or English preference is used. */
async function language(): Promise<Lang> {
  const saved = (await cookies()).get('lang')?.value as Lang | undefined;
  if (saved && LANGS.includes(saved)) return saved;
  const wanted = (await headers()).get('accept-language')?.split(',').map((l) => l.slice(0, 2).toLowerCase()) ?? [];
  return (wanted.find((l) => (LANGS as readonly string[]).includes(l)) as Lang | undefined) ?? 'en';
}

export default async function Layout({ children }: { children: React.ReactNode }) {
  const [lang, user] = await Promise.all([language(), currentUser()]);
  return (
    <html lang={lang} data-ai={hasAi() ? 'on' : 'off'}>
      <body className="flex min-h-dvh flex-col">
        <LanguageProvider initial={lang}>
          <Header user={user ? { name: user.name } : null} accounts={hasAccounts()} />
          <main id="main" className="flex grow flex-col">{children}</main>
        </LanguageProvider>
      </body>
    </html>
  );
}
