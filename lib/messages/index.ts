import type { Locale } from '../i18n.ts';
import { en } from './en.ts';
import { es } from './es.ts';
import { pt, type Messages } from './pt.ts';
export type { Messages };
export const messages:Record<Locale,Messages>={pt,en,es};
