# Contributing

You are welcome to clone or fork elo and send pull requests.

- Only the maintainer can push to this repository. Changes from anyone else arrive as pull requests from a fork.
- `main` is protected: every change goes through a pull request, the checks must pass, and the maintainer reviews it before merging. Force pushes and branch deletion are blocked.
- Workflows from outside contributors only run after the maintainer approves them, with a read-only token and without access to any secret.
- Never commit secrets, `.env*` files, databases or screenshots with personal data. Secret scanning with push protection is enabled and will reject them.
- Commit with your GitHub noreply address (`git config user.email <id>+<login>@users.noreply.github.com`). Pull requests from branches of this repository fail when a commit exposes a personal e-mail; check locally with `scripts/check-commit-emails.sh origin/main..HEAD`.
- Found a security problem? Follow [SECURITY.md](SECURITY.md) instead of opening an issue.

## Local checks

```bash
npm ci
npm test
npm run typecheck
npm run lint
```
