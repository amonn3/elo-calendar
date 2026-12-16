// Text from public bookers ends up in the owner's real calendar, where Google and Outlook turn URLs and domains into links.
// Links are replaced and bare domains are defanged (example[.]com), so a booking cannot plant a clickable phishing link.
const URL_LIKE = /\b(?:[a-z][a-z\d+.-]*:\/\/|www\.)[^\s<>"']+/gi;
const DOMAIN_LIKE = /\b((?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+)([a-z]{2,24})\b/gi;
export const LINK_PLACEHOLDER = '[link]';
export function defangLinks(text: string) {
  return text.replace(URL_LIKE, LINK_PLACEHOLDER).replace(DOMAIN_LIKE, (_, labels: string, tld: string) => `${labels.replace(/\.$/, '').replace(/\./g, '[.]')}[.]${tld}`);
}
