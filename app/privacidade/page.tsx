import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies, headers } from 'next/headers';
import { Link2 } from 'lucide-react';
import { LOCALE_COOKIE, type Locale, negotiateLocale, parseLocale } from '../../lib/i18n';
import { PolicyEn } from './policy-en';
import { PolicyEs } from './policy-es';
import { PolicyPt } from './policy-pt';

const CONTACT = 'aamonnlimaa@gmail.com';
const META: Record<Locale, { title: string; description: string; back: string }> = {
  pt: { title: 'Política de Privacidade — elo', description: 'Como o elo trata seus dados e o acesso às suas agendas Google e Microsoft.', back: 'elo — voltar para o login' },
  en: { title: 'Privacy Policy — elo', description: 'How elo handles your data and access to your Google and Microsoft calendars.', back: 'elo — back to sign in' },
  es: { title: 'Política de Privacidad — elo', description: 'Cómo elo trata tus datos y el acceso a tus agendas de Google y Microsoft.', back: 'elo — volver al inicio de sesión' },
};
const POLICY = { pt: PolicyPt, en: PolicyEn, es: PolicyEs };

async function currentLocale(): Promise<Locale> {
  return parseLocale((await cookies()).get(LOCALE_COOKIE)?.value) ?? negotiateLocale((await headers()).get('accept-language'));
}

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = META[await currentLocale()];
  return { title, description };
}

export default async function PrivacyPage() {
  const locale = await currentLocale();
  const Policy = POLICY[locale];
  return (
    <main className="legal-page">
      <article className="legal-card">
        <Link href="/login" className="brand legal-brand" aria-label={META[locale].back}>
          <span className="brand-mark"><Link2 size={22} /></span>
          <span>elo<span className="brand-period">.</span></span>
        </Link>
        <Policy contact={CONTACT} />
      </article>
    </main>
  );
}
