# CivicLoop frontend design system

## Design intent

CivicLoop is a civic service workspace for residents and municipal teams. The interface uses a warm paper canvas, ink-like text, a restrained Chennai green for primary actions, and ochre and brick red only for attention states. The identity is carried by a compact loop mark, editorial headings, clear service labels, and the same calm interaction rules across the application. The design avoids promotional claims, unverified operational analysis, decorative gradients, and mock performance metrics.

The work applies the GOV.UK and USWDS emphasis on reusable components, content hierarchy, accessible form patterns, and mobile-first government services. The Brighton & Hove and Buckinghamshire case studies reinforce the value of user-needs-led journeys, a controlled information structure, and a maintainable component system rather than a one-off visual refresh.

References:

- [GOV.UK Design System](https://design-system.service.gov.uk/)
- [U.S. Web Design System](https://designsystem.digital.gov/)
- [Brighton & Hove City Council design system case study](https://clearleft.com/work/brighton-hove-city-council-design-system)
- [Buckinghamshire Council user-focused website case study](https://www.unboxed.co/our-work/a-new-user-focused-website-for-buckinghamshire-council/)

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| Canvas | `#f3f3ed` | Application and page background |
| Surface | `#fffefa` | Forms, tables, dialogs, and work areas |
| Ink | `#202a25` | Headings and primary text |
| Muted ink | `#65736a` | Supporting text and metadata |
| Rule | `#d9ded7` | Dividers and control borders |
| Civic green | `#205a48` | Primary actions, selected navigation, verified states |
| Ochre | `#a56613` | In-progress and review states |
| Brick | `#a4322b` | Errors, urgent cases, and recurrence alerts |
| Focus | `#b15b18` | Keyboard focus outline |

Typography uses the system sans-serif stack for controls and data, with Georgia for public-service editorial headings. The scale uses a 10–11px metadata floor, 12–15px interface text, 17–22px section headings, and responsive 28–64px public landing headings. Layout spacing follows 4px increments. Surfaces use 5–12px corners and a one-pixel rule; shadows are reserved for overlays and focus surfaces.

## Layout and breakpoints

- Staff workspaces use a 254px persistent navigation rail and a flexible content area capped at 1,540px.
- Citizen reporting uses a narrower 1,040px content measure, clear service request rows, and a single prominent reporting action.
- At 900px the rail becomes an accessible off-canvas navigation panel.
- At 700px the top bar and content padding contract, report history reflows into two-column rows, and dialogs use a bottom sheet layout.
- At 440px summary numbers and actions wrap without horizontal page scrolling.

## Information architecture

Navigation follows authenticated Firebase role claims. The server remains the authorization boundary; the client hides workflows the verified role cannot use.

| Role | Main tasks |
| --- | --- |
| Public visitor | Understand the service and sign in securely |
| Citizen | Submit a civic issue, see only account-owned reports, ask the civic assistant, manage account access |
| Civic officer | Review complaints, recurring issues, service map, reports, and the civic assistant |
| Field engineer | Review complaints and recurring issues, use the service map, complete inspection workflows, ask the civic assistant |
| Administrator | Access all staff workflows and account/service status |

The citizen page is a request tracker. The staff overview is an operational queue and service pattern view. Inspection entry is limited to engineers and administrators in the interface, with API authorization unchanged. Account settings show identity and live service availability; configuration values that do not persist are not presented as editable settings.

## Components and interaction patterns

- **Navigation:** text labels with Lucide icons, visible selected state, role-appropriate destinations, mobile overlay, Escape dismissal, and `aria-current`.
- **Buttons:** green primary action, outlined secondary action, clear disabled state, and labels that describe the result.
- **Forms:** persistent labels, native required-field validation, a visible error summary, per-field focus rings, explicit optional fields, browser location only after a user action, and no fabricated location presets.
- **Dialogs:** named dialog semantics, modal announcement, initial focus, focus containment, Escape dismissal, focus restoration, and a deliberate completion action.
- **Status:** short text labels paired with restrained color and icons; color does not carry status by itself.
- **Tables and charts:** operational values come from API records. No sample trend series, fixed percentages, or inferred rainfall/engineering conclusions are presented as live data. Empty data gets an explicit empty state.
- **Maps:** real map providers remain the contextual visualization; no stock imagery is used where it would imply evidence or location accuracy.
- **Loading and errors:** show progress while fetching; API failure is explicit and does not fall back to demo records in the authenticated workspace.

## Accessibility and responsive review

The shell provides a skip link, semantic landmarks, keyboard-visible focus, accessible language controls, labelled mobile navigation, reduced-motion support, native form semantics, and text paired with status colors. The complaint dialog traps Tab navigation and returns focus to its opener when dismissed. Content layouts reflow at 900px, 700px, and 440px rather than relying on desktop-only tables or controls.

The frontend is still subject to hands-on review with screen readers, real resident usability sessions, and operational staff. Automated compilation and viewport rendering do not replace that research.
