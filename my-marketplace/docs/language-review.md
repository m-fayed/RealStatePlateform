# English and Arabic language review

## Baseline

Verified before reading project code: working directory and repository root were
`D:\realEstate`, branch `main`, and HEAD `62d263c` (`Add dark mode toggle`).
`git status --short` was clean after ignoring the known `warning:` lines.
`git ls-files` listed all three requested sentinels:
`my-marketplace/api/index.js`, `my-marketplace/src/components/Navbar.jsx`, and
`my-marketplace/server/prisma/seed.js`. Branch and HEAD remain unchanged.

## Inspection

The inventory covers all 33 original JavaScript/JSX source files, including 12 pages,
10 components, the App footer, and shared constants/helpers. It found **604 Arabic
string occurrences and 455 distinct strings/templates**. The complete original
file/line/string inventory is in [language-inventory.json](language-inventory.json).
Arabic punctuation fallbacks and numeric/email placeholders were audited separately.

Direction originally came from `index.html` (`ar`/`rtl`) plus explicit RTL on Terms,
Privacy and Contact. Several cards, forms, admin panels, upload overlays and navigation
used physical alignment, margins, borders or positions. These now use logical
utilities or direction-aware styles. Carousel arrows mirror with direction.
The centered `left-1/2` badge remains geometrically centered, and the intentionally
reversed checkout action order remains reversed in both languages. Phone/account
identifiers retain LTR isolation. Existing theme classes and red Navbar badge classes
are preserved.

The shared Axios client already handled JWT requests, multipart uploads and auth/credit
response events. Screens display server `message` strings in alerts and inline error
or success panels; the server also exposes top-level `error` strings. Server responses
mixed English, Arabic, generated Zod errors and upload errors. Localization middleware
now translates only top-level string `message`/`error` fields. Chat message objects,
user content, response fields, routes, status codes and business decisions remain intact.

## Behavior

The React language context starts from `aqari-lang`: only `en` and `ar` are accepted,
with English used for missing/invalid values. The Navbar switches immediately and
persists the choice without reloading. It shows `العربية` from English and `EN` from
Arabic, next to the theme toggle on desktop and in the mobile menu. Existing visible
feedback is translated when switching.

The inline head script resolves language and direction before paint alongside the
existing theme resolution. Switching updates HTML `lang` and `dir` synchronously.
The dictionaries export **531 matching keys per language**, including shared fixed
server messages. Numbers, currency, dates, times and relative times use Intl with
`en-US` or `ar-EG`. City option labels translate while the stored filter identifiers
remain compatible with existing databases. Listing titles, descriptions, names,
neighborhoods and chat bodies remain stored data.

Axios sends the active `Accept-Language`, including multipart requests. Server language
negotiation supports English/Arabic tags and defaults to English for missing or
unsupported headers. Generated validation errors use a translated input-validation
message. Known errors and success notices have translations; dynamic messages preserve
user-provided rejection reasons. The API bootstrap failure is localized as plain text.

Seed names, titles, neighborhoods, descriptions and chat messages are English.
City identifiers, fixed IDs, phones, credits, DEMO_MODE gating and the existing
create-only-when-listings-are-empty behavior are preserved. No seed was executed.

## Files changed

All paths below are relative to `my-marketplace/`.

| File | Reason |
| --- | --- |
| `README.md` | Document defaults, switcher, locales, server messages and adding a language; align demo examples with the English default. |
| `api/index.js` | Localize the existing plain-text API initialization error. |
| `index.html` | English entry point and pre-paint language/direction initialization beside theme logic. |
| `package.json` | Include language tests and run frontend test files sequentially. |
| `server/package.json` | Include server language tests in the existing server test command. |
| `server/prisma/seed.js` | English demo text with existing identifiers and creation guards preserved. |
| `server/src/app.js` | Install response-text localization before parsers and routes. |
| `server/src/lib/language.js` | Negotiate request language and localize fixed/dynamic response text. |
| `server/src/lib/message-dictionaries.js` | Share fixed server-message translations with the frontend feedback renderer. |
| `server/src/language.test.js` | Add six tests for negotiation, messages, validation and response-shape preservation. |
| `src/App.css` | Replace physical starter CSS edges with logical equivalents. |
| `src/App.jsx` | Translate all footer copy and format the displayed year. |
| `src/main.jsx` | Wrap the application in the language provider. |
| `src/context/language.js` | Define the shared React language context. |
| `src/context/LanguageContext.jsx` | Own language state, switching and document metadata updates. |
| `src/context/AuthContext.jsx` | Translate the existing account-refresh error. |
| `src/hooks/useLanguage.js` | Provide the context hook in the existing hook style. |
| `src/hooks/useFeedbackState.js` | Re-render visible feedback in the active language. |
| `src/i18n/dictionaries.js` | Export complete English and Arabic UI dictionaries with matching keys. |
| `src/i18n/language.js` | Resolve/persist language, direction, interpolation, feedback and city labels. |
| `src/utils/formatters.js` | Use the active Intl locale for numbers, prices, dates, times and relative times. |
| `src/services/api.js` | Add Accept-Language without changing existing token or response handling. |
| `src/services/documents.js` | Translate the document-download failure notice. |
| `src/constants/api.js` | Dictionary-backed labels with compatible city identifiers. |
| `src/components/LanguageToggle.jsx` | Add the dictionary-backed language button. |
| `src/components/Navbar.jsx` | Translate navigation/dialog/badges and add desktop/mobile language buttons. |
| `src/components/ThemeToggle.jsx` | Translate theme accessibility labels. |
| `src/components/BoostModal.jsx` | Translate boost copy and format displayed numbers. |
| `src/components/CreateListingForm.jsx` | Translate fields, placeholders, options and validation fallback. |
| `src/components/FilterPanel.jsx` | Translate filters/options and format the active-filter count. |
| `src/components/ListingCard.jsx` | Translate listing UI, format numeric details and mirror overlay positions. |
| `src/components/ModerationPanel.jsx` | Translate moderation states/actions/errors and format listing prices. |
| `src/components/ProtectedRoute.jsx` | Translate loading and retry UI. |
| `src/components/UploadFields.jsx` | Translate upload states, size/type validation, labels and accessible controls. |
| `src/pages/AdminPanel.jsx` | Translate administration copy and use logical borders/spacing and locale numbers. |
| `src/pages/Auth.jsx` | Translate login/registration/demo UI, placeholders and feedback. |
| `src/pages/BrokerDashboard.jsx` | Translate dashboard/actions/statuses and format displayed statistics. |
| `src/pages/BrokerProfile.jsx` | Translate profile UI and format listing counts. |
| `src/pages/BuyCredits.jsx` | Translate packages, checkout and history UI while preserving purchase payloads. |
| `src/pages/ChatPage.jsx` | Translate chat controls/states, format times and mirror the back arrow. |
| `src/pages/Contact.jsx` | Translate support copy and inherit document direction. |
| `src/pages/Home.jsx` | Translate hero/search/empty states and keep compatible city filters. |
| `src/pages/Inbox.jsx` | Translate conversation UI, format unread counts and use logical alignment. |
| `src/pages/ListingDetail.jsx` | Translate detail/map/contact UI, format numbers and mirror gallery controls. |
| `src/pages/Privacy.jsx` | Translate complete privacy copy and inherit document direction. |
| `src/pages/Terms.jsx` | Translate complete terms copy and inherit document direction. |
| `tests/language.test.js` | Add 12 frontend language tests covering state, direction, dictionaries, locales and requests. |
| `tests/smoke-fixture.jsx` | Render existing smoke fixtures within the language provider. |
| `tests/smoke.test.js` | Update four existing smoke tests for English defaults while retaining theme checks. |
| `docs/language-inventory.json` | Record every original Arabic occurrence by source file and baseline line. |
| `docs/language-review.md` | Record implementation, per-file reasons, verification and unverified work. |

## Verification

The continuation review preserved the existing inventory and translations, confirmed
the context/toggle/API/server/seed wiring, and corrected stale README demo examples.
The verification commands below were rerun against the preserved working tree.

- `npm test` from `my-marketplace/`: **16 tests passed, 0 failed, 0 skipped**.
  This comprises 12 language tests and four existing smoke tests. The temporary
  test build emitted a chunk-size advisory; the command passed.
- `npm run build` from `my-marketplace/`: **passed**, 108 modules transformed.
- `npm run lint` from `my-marketplace/`: **passed**, no errors or warnings.
- `npm run lint` from `my-marketplace/server/`: **passed**, no errors or warnings.
- **Server tests NOT RUN: TEST_DATABASE_URL is not set.** This includes the six
  new server language tests. No database connection string was printed or substituted.
- Frontend Arabic scan: `rg -n '[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]' my-marketplace/src --glob '!dictionaries.js'`:
  **no remaining occurrences**. A JSX text/visible-attribute scan also found no
  remaining hardcoded English text in component markup.
- `git diff --check`: **passed**. Git's known warnings about ignore-file access and
  CRLF conversion were informational.
- Final scope review: all changed/untracked files are under `my-marketplace/`;
  no schema/migrations, controller/payment/credit/auth-token logic, route files,
  local .env files, root project copy or CI workflow were edited. No dependencies
  were added; no formatter, commit, push, merge or deployment was run.

## NOT VERIFIED

- Visual appearance of each page in English/Arabic, desktop/mobile and light/dark
  themes; Arabic visual parity and red badge colors were checked in source only.
- Actual browser click interaction, reload persistence and real first-paint timing;
  these behaviors were checked through code, rendering tests and head-script execution.
- Live API requests, database-backed workflows, server language tests and actual
  seed/re-seed execution. No test database was configured and no database was changed.
