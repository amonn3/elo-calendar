# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Report them privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Only the maintainer can see the report.

Include the affected route or file, the steps to reproduce, and the impact you observed. You will get an answer as soon as possible, and fixes are published through a GitHub security advisory once they are deployed.

## Supported versions

Only the current `main` branch, deployed at https://elo-calendar.vercel.app, receives security fixes.

## Scope

In scope: the elo web app and its API routes, authentication and sessions, the OAuth connections with Google, Microsoft and Calendly, public booking links, and this repository's workflows.

Out of scope: denial of service through traffic volume, social engineering, and vulnerabilities in Google, Microsoft, Calendly, Vercel or Neon themselves.

Please test only against your own account and data. Do not access other people's calendars or degrade the service for other users.
