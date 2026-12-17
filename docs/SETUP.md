# Configuração do elo

## 1. Login local

O projeto já tem cadastro e login por e-mail/senha. Rode `npm ci` e `npm run dev`, abra `http://127.0.0.1:5173/login` e crie sua própria conta. Nada é pré-cadastrado.

O SQLite em `.data/elo.sqlite` serve somente ao desenvolvimento. Não apague esse arquivo se quiser conservar os usuários e conexões locais. A chave `TOKEN_ENCRYPTION_KEY` deve continuar a mesma para ler conexões já cadastradas; gerar outra chave exige reconectar as contas.

### Rotação da chave de criptografia

Os tokens são gravados como `v<versão>.…`, amarrados à tabela, à linha e à coluna onde ficam. Para trocar a chave sem desconectar ninguém:

1. Gere uma chave nova e cadastre-a como `TOKEN_ENCRYPTION_KEY_V2` (mantenha `TOKEN_ENCRYPTION_KEY`, que é a versão 1).
2. Defina `TOKEN_ENCRYPTION_KEY_VERSION=2`. Valores novos passam a usar a versão 2; os antigos continuam abrindo com a versão 1.
3. Os tokens são regravados a cada renovação de acesso (cerca de uma hora) e os links de agendamento expiram em até 31 dias. Contas paradas podem guardar valores antigos por mais tempo: antes de remover a versão 1, confira no banco que nenhum token começa com `v1.` ou está sem prefixo de versão.

## 2. Banco de produção

Crie um PostgreSQL, por exemplo pelo marketplace da Vercel. Copie a URL de conexão para `DATABASE_URL` nas variáveis de ambiente do projeto Vercel. Prefira a URL com pool de conexões fornecida pelo serviço. Preserve os parâmetros TLS da URL.

Adicione também:

| Variável | Conteúdo |
| --- | --- |
| `APP_URL` | Origem HTTPS estável do app, sem caminho, por exemplo `https://seu-app.vercel.app` |
| `DATABASE_URL` | URL privada do PostgreSQL |
| `TOKEN_ENCRYPTION_KEY` | 32 bytes aleatórios codificados em base64 |
| `GOOGLE_CLIENT_ID` | Client ID OAuth do Google, quando configurado |
| `GOOGLE_CLIENT_SECRET` | Client secret OAuth do Google |
| `MICROSOFT_CLIENT_ID` | Application/client ID do Microsoft Entra |
| `MICROSOFT_CLIENT_SECRET` | Valor do client secret do Microsoft Entra |
| `CALENDLY_CLIENT_ID` | Opcional. Client ID do app OAuth do Calendly |
| `CALENDLY_CLIENT_SECRET` | Opcional. Client secret do app OAuth do Calendly |
| `MICROSOFT_TENANT_ID` | `common` para contas pessoais e organizacionais |

Gere a chave com `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` e salve-a apenas nas configurações privadas do ambiente. Não envie segredos em commits, issues ou mensagens.

Com as variáveis do banco carregadas no ambiente, aplique o esquema:

```bash
npm run db:migrate
```

A migração é idempotente. Produção não cria tabelas durante cada request. O modelo de workflow de deploy aplica a migração antes de publicar quando ativado. Usuários locais não são copiados para o banco de produção; crie sua conta no ambiente publicado.

## 3. Google Calendar

No Google Cloud Console:

1. Crie um projeto e habilite a **Google Calendar API**.
2. Configure a tela de consentimento OAuth; durante os testes, adicione os e-mails que irão autorizar o app como usuários de teste.
3. Crie credenciais OAuth do tipo **Web application**.
4. Cadastre a URI de redirecionamento exata: `APP_URL/api/connections/google/callback`, substituindo `APP_URL` pela origem do ambiente.
5. Salve o Client ID e Client secret nas variáveis privadas do ambiente e reinicie/republique.

O app solicita identificação da conta, leitura da lista de agendas e acesso aos eventos. Após entrar no elo, clique **Conectar conta → Google**, escolha uma conta e autorize. Repita para as outras contas.

Referência: [OAuth para aplicações web](https://developers.google.com/identity/protocols/oauth2/web-server), [Google Calendar API](https://developers.google.com/workspace/calendar/api/guides/overview).

## 4. Microsoft Calendar

No Microsoft Entra admin center:

1. Registre um aplicativo, escolhendo os tipos de conta que pretende aceitar. Para contas pessoais e organizacionais, use a opção correspondente a ambos.
2. Em Authentication, adicione a plataforma **Web** e a URI `APP_URL/api/connections/microsoft/callback`.
3. Adicione permissões **delegadas** do Microsoft Graph: `User.Read` e `Calendars.ReadWrite`; o fluxo solicita também `offline_access`.
4. Crie um client secret e salve o **valor** nas variáveis privadas, junto ao Application/client ID.
5. Reinicie/republique e conecte a conta pelo elo.

Para testar OAuth local com Microsoft, use uma URI de loopback permitida pelo Entra; se optar por `http://localhost:5173`, ajuste `APP_URL` e abra o elo nesse mesmo host, do login até o callback. Cookies de `localhost` e `127.0.0.1` são distintos. Em produção, use a URL HTTPS estável.

Ao desconectar uma conta, o elo apaga os tokens e revoga o acesso no Google e no Calendly. A Microsoft não oferece revogação por token: o refresh token apagado deixa de ser usado pelo elo, e o usuário encerra a autorização de vez removendo o elo em [Meus Aplicativos](https://myapplications.microsoft.com/) (ou em [account.live.com/consent/Manage](https://account.live.com/consent/Manage) para contas pessoais).

Referência: [Fluxo de autorização Microsoft](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow), [restrições de redirect URI](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url), [Microsoft Graph Calendar](https://learn.microsoft.com/en-us/graph/api/resources/calendar).

## 4.1 Calendly (opcional)

Os links de horários livres do elo funcionam sem o Calendly. O Calendly é só uma segunda opção no modal "Compartilhar horários".

1. Em https://calendly.com/app/developer, abra **OAuth apps** e crie um app.
2. Redirect URI: `${APP_URL}/api/calendly/callback` (ex.: `https://elo-calendar.vercel.app/api/calendly/callback`). O ambiente **Sandbox** aceita `http://localhost`; o de **Production** exige HTTPS.
3. Escopos: `users:read` e `event_types:write`.
4. Copie o client ID e o client secret (o Calendly mostra só uma vez) para `CALENDLY_CLIENT_ID` e `CALENDLY_CLIENT_SECRET`.

O fluxo usa PKCE (S256). O token de acesso dura 2 horas, e o refresh token é de uso único: cada renovação grava o novo token antes de qualquer outra chamada. O elo cria um *one-off event type* com `date_setting.type = "spots"` contendo só os horários livres calculados a partir de todas as agendas conectadas, porque a API do Calendly não aceita horários ocupados vindos de outros apps.

Referência: [Criar um app OAuth](https://developer.calendly.com/docs/authentication/creating-an-oauth-app), [escopos](https://developer.calendly.com/docs/authentication/scopes), [one-off event types](https://developer.calendly.com/api-docs/calendly-api/event-types/create-one-off-event-type).

## 5. Vercel

### Ambiente de produção

- URL pública: https://elo-calendar.vercel.app
- Runtime: Next.js com Node.js 24.x e banco PostgreSQL (Neon) conectado ao ambiente Production.
- `APP_URL`, `DATABASE_URL` e `TOKEN_ENCRYPTION_KEY` ficam cadastradas na Vercel; a chave é um Secret.
- O repositório está conectado pelo GitHub App da Vercel apenas para previews; produção sai do workflow de deploy.

IDs de projeto, equipe e banco não ficam neste documento porque o repositório é público: consulte-os no dashboard da Vercel ou com `vercel project ls`.

Configure **Next.js**, Node.js **24.x**, instalação `npm ci`, build `npm run build` e diretório de saída automático do Next.js. Este app tem rotas de servidor e não usa saída estática.

### Deploy automático em cada merge na main

A produção é publicada pelo workflow **Deploy to Vercel** (`.github/workflows/deploy.yml`), disparado em cada push na `main` (e manualmente, se preciso). Ele roda os testes, baixa as variáveis de produção, **aplica o esquema do banco** e só então compila e publica. Assim nenhuma versão chega à produção antes das tabelas que ela usa.

- O `vercel.json` declara `git.deploymentEnabled.main: false`: a integração Git da Vercel continua gerando previews dos PRs, mas não publica a `main`, para não haver dois deploys concorrentes.
- Variáveis do tipo Secret na Vercel (`TOKEN_ENCRYPTION_KEY`, credenciais OAuth) não são baixadas pelo `vercel pull`; o workflow só confere o `DATABASE_URL` antes da migração. Em runtime a Vercel injeta todas normalmente.

Referências: [integração Git](https://vercel.com/docs/git), [configuração de branches](https://vercel.com/docs/project-configuration/git-configuration).

### Vínculo pela CLI

Verifique primeiro a identidade e os projetos da equipe:

```bash
vercel whoami
vercel teams ls
vercel project inspect elo-calendar --scope <seu-escopo> --json
```

Se o projeto ainda não existir, crie-o com `vercel project create elo-calendar --scope <seu-escopo>`. Depois configure e conecte:

```bash
vercel project update elo-calendar --scope <seu-escopo> --framework nextjs --node-version 24.x --install-command 'npm ci' --build-command 'npm run build' --auto-detect output-directory --yes
vercel link --yes --scope <seu-escopo> --project elo-calendar
vercel git connect https://github.com/amonn3/elo-calendar.git --yes --scope <seu-escopo>
vercel project inspect elo-calendar --scope <seu-escopo> --json
```

Confirme na resposta/configuração remota que `link.productionBranch` é `main`; ajuste a Production Branch no painel se necessário. A CLI grava o vínculo real em `.vercel/project.json`, ignorado pelo Git. Não preencha esse arquivo com o ID de outro projeto.

Após configurar as variáveis e aplicar o esquema, publique a primeira versão e confirme o estado `READY`. Para verificar o gatilho Git, observe o deployment criado por um commit/merge real na `main` e compare seu SHA com o commit publicado.

Se as consultas de identidade falharem por bloqueio de rede do ambiente, o vínculo remoto ainda não está confirmado. Credenciais locais existentes não significam que a tarefa tenha acesso à API da Vercel.

Antes do primeiro uso, aplique o esquema no banco de produção. As credenciais Google/Microsoft podem ser adicionadas depois; enquanto estiverem ausentes, os respectivos botões de conexão ficam indisponíveis. Cadastro/login precisam do banco configurado, mesmo sem OAuth.

As verificações de PR rodam em `.github/workflows/checks.yml`. O workflow de deploy está ativo e precisa destes secrets no repositório:

- `VERCEL_TOKEN`: token de deploy da sua conta.
- `VERCEL_ORG_ID`: ID da sua conta/time Vercel.
- `VERCEL_PROJECT_ID`: ID do projeto importado.

O workflow baixa as variáveis de produção da Vercel, confere o banco, aplica o esquema, compila e publica. Não há secrets incluídos no código. Sem esses secrets o workflow falha logo no início e nada é publicado.

Depois de publicar, teste: cadastrar → sair → entrar → conectar suas três contas → confirmar agendas e horários → criar um evento em uma conta → conferir no calendário original.

## 6. Contribuições no GitHub

Os commits representam mudanças reais e usam os horários reais da implementação. Para contabilização no perfil, o e-mail do autor precisa estar associado à sua conta; commits na branch principal atendem à parte de branch da regra. Em um repositório privado, habilite a exibição de contribuições privadas se quiser que apareçam no gráfico público.

Use o endereço noreply do GitHub (`<id>+<login>@users.noreply.github.com`) como e-mail dos commits e ative em GitHub → Settings → Emails as opções **Keep my email address private** e **Block command line pushes that expose my email**. O CI recusa pull requests de branches deste repositório com commits que exponham um e-mail pessoal.

Referência: [Critérios de contribuição do GitHub](https://docs.github.com/en/account-and-profile/how-tos/setting-up-and-managing-your-github-profile/managing-contribution-settings-on-your-profile/troubleshooting-missing-contributions).
