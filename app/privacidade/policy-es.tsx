import Link from 'next/link';
// Spanish translation of policy-pt.tsx, which is the reference text.
export function PolicyEs({ contact }: { contact: string }) {
  return (
    <>
      <h1>Política de Privacidad</h1>
      <p className="legal-updated">Última actualización: 8 de noviembre de 2026</p>

      <p>
        elo es un calendario que reúne, en una sola pantalla, las agendas de las cuentas de Google y Microsoft que
        decides conectar. Esta página explica qué datos usa elo, para qué y cómo mantienes el control sobre ellos.
      </p>

      <h2>1. Datos de tu cuenta en elo</h2>
      <p>Para crear y mantener tu cuenta, elo almacena:</p>
      <ul>
        <li>tu nombre y correo electrónico;</li>
        <li>tu contraseña, guardada solo como hash (scrypt con salt individual) — la contraseña en sí nunca se almacena;</li>
        <li>las sesiones de inicio de sesión activas, identificadas por una cookie HttpOnly que el navegador no expone a scripts.</li>
      </ul>

      <h2>2. Datos de las cuentas de Google y Microsoft</h2>
      <p>
        Cuando conectas una cuenta, la autorización ocurre directamente en la pantalla de Google o de Microsoft. elo
        nunca recibe tu contraseña de esos proveedores. Con tu permiso, elo accede a:
      </p>
      <ul>
        <li>
          <strong>Identificación básica de la cuenta</strong> (nombre, correo e identificador) — para mostrar qué
          cuenta está conectada.
        </li>
        <li>
          <strong>Lista de agendas</strong> — para mostrar tus agendas y permitirte elegir dónde crear eventos.
        </li>
        <li>
          <strong>Eventos</strong> — para mostrar tus compromisos y para crear, editar o eliminar eventos cuando lo
          pidas explícitamente en la interfaz.
        </li>
      </ul>
      <p>
        Los eventos se consultan en los proveedores en el momento en que abres o actualizas el calendario.{' '}
        <strong>No se almacenan</strong> en el servidor de elo. elo guarda solo lo necesario para mantener la
        conexión: nombre, correo e identificador de la cuenta, el color elegido y los tokens de acceso, cifrados con
        AES-256-GCM. Los tokens nunca se envían al navegador. Si cambias el nombre, el color u ocultas una agenda,
        elo también guarda su identificador y esas elecciones, que solo valen en elo.
      </p>
      <p>
        En el navegador, elo usa el almacenamiento local y cookies solo para preferencias de visualización, como el
        tema, el idioma y qué agendas están ocultas.
      </p>

      <h2>3. Uso limitado de los datos de Google</h2>
      <p>
        El uso y la transferencia a cualquier otra aplicación de la información recibida de las API de Google
        cumplen la{' '}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Política de Datos de Usuario de los Servicios de API de Google
        </a>
        , incluidos los requisitos de Uso Limitado. Los datos de tus agendas se usan exclusivamente para ofrecerte
        las funciones del calendario. No se venden, no se usan para publicidad, no se comparten con terceros y no
        se usan para entrenar modelos de inteligencia artificial.
      </p>

      <h2>4. Con quién se comparten los datos</h2>
      <p>
        Con nadie, aparte de la infraestructura necesaria para que la app funcione: el alojamiento en Vercel y la
        base de datos PostgreSQL en Neon, que procesan los datos descritos arriba en nombre de elo. Las consultas a
        las agendas van directamente del servidor de elo a Google o Microsoft.
      </p>

      <p>
        <strong>Enlaces de reserva.</strong> Si creas un enlace de reserva de elo, quien tenga el enlace solo ve tu
        nombre y los horarios libres dentro del periodo que elegiste, nunca títulos ni detalles de tus eventos. El
        nombre, el correo y el mensaje de quien reserva van a la descripción del evento creado en la agenda que
        elegiste. Cuando esa agenda es de Google o Microsoft, quien reserva también entra como invitado y el proveedor
        le envía la invitación por correo. Si el enlace exige tu aprobación, esos datos se guardan en elo solo mientras
        la solicitud espera respuesta, y se borran cuando la apruebas o rechazas, o cuando vence. Puedes desactivar el
        enlace en cualquier momento.
      </p>
      <p>
        <strong>Calendly.</strong> Si conectas Calendly, elo guarda los tokens de esa conexión cifrados y envía a
        Calendly solo los horarios libres del enlace que decidas crear. Las reservas hechas con ese enlace siguen la
        política de privacidad de Calendly.
      </p>

      <h2>5. Tu control sobre el acceso</h2>
      <ul>
        <li>
          <strong>Desconectar una cuenta</strong> en elo borra de inmediato los tokens y los datos de esa conexión.
          Tus eventos siguen intactos en el proveedor.
        </li>
        <li>
          También puedes revocar el acceso directamente en el proveedor:{' '}
          <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">
            Cuenta de Google → Aplicaciones y servicios de terceros
          </a>{' '}
          o{' '}
          <a href="https://account.live.com/consent/Manage" target="_blank" rel="noreferrer">
            Cuenta Microsoft → Aplicaciones con acceso
          </a>
          .
        </li>
        <li>
          Para eliminar tu cuenta de elo y todos los datos asociados, escribe a{' '}
          <a href={`mailto:${contact}`}>{contact}</a>.
        </li>
      </ul>

      <h2>6. Seguridad</h2>
      <p>
        Todo el tráfico usa HTTPS. Los tokens de los proveedores se cifran en el servidor, el flujo de autorización
        usa PKCE y protección contra reutilización, y cada usuario solo tiene acceso a sus propias conexiones.
      </p>

      <h2>7. Cambios y contacto</h2>
      <p>
        Si esta política cambia, la fecha en la parte superior de la página se actualizará. Las dudas sobre
        privacidad pueden enviarse a <a href={`mailto:${contact}`}>{contact}</a>.
      </p>
      <p>Esta traducción se ofrece por comodidad; si difiere de la versión en portugués, prevalece la versión en portugués.</p>

      <p className="legal-back">
        <Link href="/login">← Volver a elo</Link>
      </p>
    </>
  );
}
