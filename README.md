This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Admin console

The administration console is available at `/admin` to credential-authenticated staff. Emails listed in `ADMIN_EMAILS` are bootstrap super administrators. Other staff records require a supported `adminRole` and `adminStatus: "active"` on the existing user document. Permissions are checked server-side for both pages and API operations; role assignments are re-read from MongoDB so a changed or disabled assignment is denied without relying on frontend visibility.

Supported roles are `super_admin`, `operations_admin`, `compliance_officer`, `finance_officer`, `customer_support_officer`, and `auditor`. The current staff-role management interface is not yet implemented; non-bootstrap assignments must be provisioned through a trusted administrative process until that phase is complete.

The implemented console areas are:

- `/admin`: live counts and recorded account balances from MongoDB.
- `/admin/customers`: searchable, filtered, paginated customer directory and dynamic customer profiles. Operations administrators can update personal/contact details with a required reason and audit record; compliance officers can manage identity fields. Authorized administrators can view accounts and initiate audited ledger adjustments directly from the customer profile. Sign-in email, verification decisions, and account numbers remain controlled by their dedicated workflows.
- `/admin/accounts`: account directory with audited status transitions, owner contact links, and account detail pages at `/admin/accounts/[accountId]`. Account details include the owner profile and paginated posted ledger history. Finance officers and super administrators can post immediate credits, debits, or target-balance adjustments with a required reason. Each adjustment creates a balanced USD journal and audit record in a MongoDB transaction; debits cannot overdraw an account, and closed accounts cannot be adjusted.
- `/admin/ledger`: read-only, paginated ledger journal directory backed by the `ledger_journals` collection.
- `/admin/audit`: latest administrative status changes and their required reasons.
- `/admin/gmail-setup`: configure the application's email delivery account.
- `/admin/notifications`: send announcements to all customers or individually selected users; each gets an email and dashboard notification.
- `/admin/support`: manage customer chat availability and incoming-chat email alerts, and reply to customer conversations from the admin inbox.

Google sign-in requires a Google-verified email and records that verification locally; completing OAuth does not depend on Gmail API email delivery. New Google sign-ups receive a warm welcome email, while password-based sign-ups receive a welcome and email-verification message. The configured Gmail sender is also used for account verification, password and transaction PIN resets, transaction alerts, administrator announcements, account-status alerts, and support replies.

`/dashboard/transfers` supports internal USD transfers between active Finorra accounts. The recipient's account-holder name must be confirmed before authorization with a four-digit transaction PIN. PINs are stored as bcrypt hashes and four consecutive failed attempts temporarily lock transaction authorization for one hour; every transfer is posted atomically to the customer ledger. `/dashboard/bill-payments` and `/dashboard/buy-data` use the same PIN authorization and post internal customer debits atomically. These bill and data entries are Finorra records only: no external utility, mobile, bank, or payment provider is contacted, and no external service is fulfilled. Savings goals accept PIN-authorized contributions from an account selected by the customer; each contribution atomically debits that account, credits the internal savings-goal ledger, and updates goal progress. Planned schedules do not automatically move money. Customer transactions appear in dashboard history and notifications; debit and credit alerts are also emailed through the configured Gmail sender.

Customer suspension blocks credential and Google sign-in and denies protected customer data/action endpoints. Disabling an individual account marks it `suspended`, blocks transactions until an administrator re-enables it, and alerts the account holder by email and dashboard notification with a link to support chat. Customer and account status changes require a reason and are written to `admin_audit_logs`; the console exposes no edit/delete action for those records. Customers can message support from `/dashboard/support`; replies appear in the chat and dashboard notifications and are also emailed. The admin inbox badge tracks unread customer messages, and admins can toggle chat availability and email alerts. Balance adjustments update the account projection and, for a primary account, the customer's existing balance snapshot. They are internal record adjustments only and do not send or settle money through an external bank or payment rail. The overview and directories use records already present in MongoDB; no demo customers, balances, or transactions are generated.

Customer personal information is hidden from roles without `customers.pii.view`; those roles cannot search the directory using personal identifiers. Environment-allowlisted administrators retain full access as super administrators.

### Ledger migration

The app currently stores legacy account balances as numeric snapshots. The controlled migration prepares balanced USD opening-balance journals and ledger balance projections while preserving those snapshots. It handles existing accounts and positive legacy user balances that do not yet have an account. If an account is adjusted before the migration is applied, the adjustment transaction first records that account's existing stored balance as an opening journal; it then posts the requested adjustment atomically. This does not migrate other accounts, represent a bank reconciliation, or move external funds.

Run the dry-run first with the development database configured:

```powershell
$env:NODE_ENV = "development"
npm run ledger:migrate
```

Only after reviewing the report and reconciling its values should an operator explicitly apply it:

```powershell
npm run ledger:migrate -- --apply --confirm=FINORA_LEDGER_V1
```

The apply path requires `NODE_ENV=development` in the calling shell, the explicit confirmation argument, and MongoDB transactions. The migration was not run as part of this code change. MongoDB must support transactions; unsupported deployments fail rather than falling back to non-atomic writes.

For local development only, `ADMIN_TEST_PASSWORD` may be set in `.env.local` and is accepted only when `NODE_ENV` is `development`. Do not use a development test password for a deployed environment. Configure a verified administrator with a securely stored password for other environments.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
