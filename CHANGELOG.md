# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com), and versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

### Added

- Assessment engine with 48 controls, transparent scoring and coverage
- Intelligence graph with four rules for combined risks
- Dashboard, scanner, identity, SharePoint, Copilot, licence, threat and compliance pages
- Remediation with approval, risk acceptance and verification by a new assessment
- PowerShell studio with 18 script templates
- Seven reports as PDF, CSV, JSON and print
- Schedules, job history, notifications and audit log
- Several tenants, with isolation in the application and in PostgreSQL
- Guardian AI with local rules, Azure OpenAI and OpenAI-compatible endpoints
- Live mode with Entra sign-in and read-only collectors. Not yet verified against a real tenant
- Demo mode with three fictional tenants
- Container image, Compose file and Azure template
- Website and documentation
- Apache License 2.0

### Fixed

- Sign-in with Entra failed because the nonce was not passed to the Microsoft library
- Sign-in failed when the session was saved
- Values from a failed database query are no longer written to the log

Version 0.5.0 is a rebuild from the ground up. It shares no code with earlier prototypes.
