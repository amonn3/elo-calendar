// Run tests in-process so the same checks also work in environments that restrict child-process I/O.
await import('../test/auth.test.ts');
await import('../test/calendar.test.ts');
await import('../test/color.test.ts');
await import('../test/calendar-sync.test.ts');
await import('../test/calendar-preferences.test.ts');
await import('../test/custom-calendars.test.ts');
await import('../test/oauth.test.ts');
await import('../test/report-parser.test.ts');
await import('../test/theme.test.ts');
await import('../test/i18n.test.ts');
await import('../test/sharing.test.ts');
await import('../test/booking-invites.test.ts');
await import('../test/booking-approval.test.ts');
await import('../test/booking-rolling.test.ts');
await import('../test/csp.test.ts');
if(process.argv.includes('--browser'))await import('../test/e2e.browser.ts');
export {};
