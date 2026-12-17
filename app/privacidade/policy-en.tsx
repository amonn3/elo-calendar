import Link from 'next/link';
// English translation of policy-pt.tsx, which is the reference text.
export function PolicyEn({ contact }: { contact: string }) {
  return (
    <>
      <h1>Privacy Policy</h1>
      <p className="legal-updated">Last updated: November 8, 2026</p>

      <p>
        elo is a calendar that brings together, on a single screen, the calendars of the Google and Microsoft accounts
        you decide to connect. This page explains which data elo uses, what for, and how you stay in control of it.
      </p>

      <h2>1. Your elo account data</h2>
      <p>To create and maintain your account, elo stores:</p>
      <ul>
        <li>your name and email;</li>
        <li>your password, kept only as a hash (scrypt with an individual salt) — the password itself is never stored;</li>
        <li>active login sessions, identified by an HttpOnly cookie that the browser does not expose to scripts.</li>
      </ul>

      <h2>2. Google and Microsoft account data</h2>
      <p>
        When you connect an account, authorization happens directly on the Google or Microsoft screen. elo never
        receives your password for these providers. With your permission, elo accesses:
      </p>
      <ul>
        <li>
          <strong>Basic account identification</strong> (name, email and identifier) — to show which account is
          connected.
        </li>
        <li>
          <strong>Calendar list</strong> — to display your calendars and let you choose where to create events.
        </li>
        <li>
          <strong>Events</strong> — to display your appointments and to create, edit or delete events when you
          explicitly ask for it in the interface.
        </li>
      </ul>
      <p>
        Events are fetched from the providers when you open or refresh the calendar. They are{' '}
        <strong>not stored</strong> on elo’s server. elo keeps only what is needed to maintain the connection: the
        account’s name, email and identifier, the chosen color and the access tokens, encrypted with AES-256-GCM.
        Tokens are never sent to the browser. If you rename, recolor or hide a calendar, elo also keeps its
        identifier and those choices, which apply only in elo.
      </p>
      <p>
        In the browser, elo uses local storage and cookies only for display preferences, such as the theme, the
        language and which calendars are hidden.
      </p>

      <h2>3. Limited use of Google data</h2>
      <p>
        elo’s use and transfer to any other app of information received from Google APIs will adhere to the{' '}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. Your calendar data is used exclusively to provide the calendar
        features to you. It is not sold, not used for advertising, not shared with third parties and not used to
        train artificial intelligence models.
      </p>

      <h2>4. Who the data is shared with</h2>
      <p>
        No one, apart from the infrastructure needed for the app to work: hosting on Vercel and the PostgreSQL
        database on Neon, which process the data described above on elo’s behalf. Calendar requests go directly
        from elo’s server to Google or Microsoft.
      </p>

      <p>
        <strong>Booking links.</strong> If you create an elo booking link, anyone with the link sees only your name
        and the free times within the window you chose, never the titles or details of your events. The name, email
        and message of whoever books go into the description of the event created in the calendar you chose. When that
        calendar is a Google or Microsoft one, the person who booked is also added as a guest, and the provider emails
        them the invitation. If the link requires your approval, these details are kept in elo only while the request
        waits for an answer, and are deleted when you approve or reject it, or when it expires. You can turn the link
        off at any time.
      </p>
      <p>
        <strong>Calendly.</strong> If you connect Calendly, elo keeps that connection’s tokens encrypted and sends
        Calendly only the free times of the link you decide to create. Bookings made through that link follow
        Calendly’s privacy policy.
      </p>

      <h2>5. Your control over access</h2>
      <ul>
        <li>
          <strong>Disconnecting an account</strong> in elo immediately deletes that connection’s tokens and data.
          Your events remain intact with the provider.
        </li>
        <li>
          You can also revoke access directly with the provider:{' '}
          <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">
            Google Account → Third-party apps and services
          </a>{' '}
          or{' '}
          <a href="https://account.live.com/consent/Manage" target="_blank" rel="noreferrer">
            Microsoft account → Apps with access
          </a>
          .
        </li>
        <li>
          To delete your elo account and all associated data, write to{' '}
          <a href={`mailto:${contact}`}>{contact}</a>.
        </li>
      </ul>

      <h2>6. Security</h2>
      <p>
        All traffic uses HTTPS. Provider tokens are encrypted on the server, the authorization flow uses PKCE and
        replay protection, and each user can only access their own connections.
      </p>

      <h2>7. Changes and contact</h2>
      <p>
        If this policy changes, the date at the top of the page will be updated. Privacy questions can be sent to{' '}
        <a href={`mailto:${contact}`}>{contact}</a>.
      </p>
      <p>This translation is provided for convenience; if it differs from the Portuguese version, the Portuguese version prevails.</p>

      <p className="legal-back">
        <Link href="/login">← Back to elo</Link>
      </p>
    </>
  );
}
