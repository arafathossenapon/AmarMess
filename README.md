# AmarMess

**Meals, deposits, and monthly balances for a shared mess**

AmarMess gives members a shared record of what they ate, what they paid, and whether they owe money or have a balance in their favor. It grew out of an existing mess moving its accounts from a previous meal manager.

[Open AmarMess](https://amar-mess.vercel.app/) · [How balances are calculated](#how-balances-are-calculated)

## What you can do

### Record meals and expenses

- **Meals** — record breakfast, lunch, and dinner for one member or everyone. The form supports fractional counts, loads saved counts for the selected date, and can prefill unsaved meals from reusable defaults.
- **Deposits** — record payments or negative adjustments with an optional note. After saving a meal or deposit, close the confirmation, return Home, or enter another record.
- **Meal costs** — record grocery costs and a shopping note. Select multiple shoppers with removable name chips and optionally credit their deposits for equal shares of the amount spent.
- **Shared costs** — choose who shares a bill and see the exact amount per member before saving.
- **Individual costs** — enter a separate charge per member. Everyone starts selected, and you can uncheck members who should be excluded.
- **Bazar dates** — members manage their own shopping dates. The manager can also manage other members’ dates.

### Review and close a month

- **Home** shows total deposits, meal rate, costs, and cash balance. It also shows a personal summary and each member’s balance and cost breakdown.
- **Active Month Details** groups records in sticky tabs. The manager can edit one member’s meal for a given date or edit and remove deposits, meal costs, shared costs, and individual costs.
- **All Month Details** keeps past periods available for review. When the manager starts a new period, they can carry each member’s closing balance forward.
- **PDF reports** include period totals, member balances, and ledger entries. **Notifications** show recorded meal, deposit, and expense activity.
- **Mobile navigation** includes a left-side menu and bottom shortcuts. Wide ledger tables scroll horizontally.

### Manage your account

| Role | What they can do |
| --- | --- |
| Member | Activate an invited account, view the ledger, manage their own bazar dates, and update profile details and password. |
| Manager | Invite members, delegate meal, deposit, and expense entry, edit active records, import an existing ledger, close periods, and transfer the manager role. |
| Owner | Issue account recovery codes independently of who holds the manager role. |

Members can set English or Bangla in Profile. The preference follows the account and applies to navigation and key screens, with some messages still in English. Members can upload, replace, or remove their own photo. Photos appear in the Home cards and member directory. The photo and name in the header open Profile.

Sign-in and account activation use separate autofill fields. Owner-issued password reset codes work without email OTP, expire after 15 minutes, and can be redeemed once. A successful reset ends prior sessions.

## How balances are calculated

| Ledger item | Rule |
| --- | --- |
| Meal rate | Total grocery costs divided by recorded meals. The rate stays pending until meals are recorded. |
| Member meal cost | The member’s share of grocery costs, proportional to their recorded meals. |
| Shared cost | Split equally among the selected members, with leftover paisa allocated so the shares match the total. |
| Individual cost | The amount entered for that member. |
| Member balance | Opening balance plus net deposits, minus meal, shared, and individual costs. |

> **Example shared bill**
>
> A ৳822 charge split among seven members gives six shares of ৳117.43 and one share of ৳117.42. The form and the server use the same allocation rules.

Amounts are stored in whole paisa. Ledger dates follow Asia/Dhaka.

## Tools and technologies

| Layer | Tools |
| --- | --- |
| Interface | TypeScript, React and TSX, Next.js, CSS, Tailwind CSS, Lucide React |
| API and validation | Node.js, Express, Zod |
| Authentication | Better Auth |
| Data | MongoDB Atlas, MongoDB Node.js driver, Mongoose |
| Reports | jsPDF |
| Build and hosting | npm, Webpack, GitHub, Vercel |
| Migration and verification | Python, pdfplumber, TypeScript checks, browser testing |

## How the project fits together

- [Interface](app/page.tsx), [styles](app/style.css), and [Bangla translations](app/language.ts) cover the dashboard, forms, and account screens.
- The [ledger API](pages/api/ledger.ts) validates requests and enforces member permissions.
- The [accounting model](lib/domain.ts) defines split and balance rules. The [importer](lib/ledger-import.ts) reconciles imported totals before saving into an empty workspace.
- The [data store](lib/store.ts) connects authentication and the ledger to MongoDB. Revision checks protect the ledger from silently overwriting concurrent edits.

## Project history

1. Built the ledger around fractional meals, deposits, three expense types, and accounting periods.
2. Added invitation-based accounts, role delegation, bazar dates, month history, and PDF reports.
3. Imported an initial 95 records from the previous ledger’s PDF and reconciled member balances against the source report.
4. Refined the mobile dashboard and entry forms, then added recovery codes, in-place ledger edits, and save confirmations.
5. Added balance-focused member cards, Bangla preferences, profile photos, and a Profile shortcut in the header.

## Planned improvements

- Extend Bangla coverage to the remaining messages and screens.
- Add an Owner-managed workflow for correcting a member’s login email.

<sub>README editorial approach adapted from <a href="https://heydamir.design/unslop">Unslop by Damir Sokolovsky</a> under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</sub>
