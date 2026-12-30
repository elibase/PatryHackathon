# Relay

Relay is a local workspace for a construction project manager who needs to chase outstanding items across projects. It imports a register, groups overdue work by person or project and prepares one editable reminder per recipient. Approval records a local decision. Relay has no mail transport.

## Run locally

Use Node.js 24.12 or later in the Node 24 line, npm and a writable working directory. Install from the repository root.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. For a production run use `npm run build` followed by `npm start`. Use the original Project 1 sample data.xlsx supplied by the organizers. The workbook is excluded from Git. Import expects the Register, Contacts and Settings sheets and their original column names.

For AI generation, create a local file named `.env.local` in the repository root before starting the server. Use your own Gemini API key with access to gemini-3.1-flash-lite. Check your project quota and billing in Google AI Studio. Restart the server after changing the key.

```dotenv
API_KEY="your-key-here"
```

The key stays on the server. With no key you can still import, edit, write reminders manually, compare and approve. Generation needs network access. Use only the provided or fictional data. An explicit generation request sends the eligible item descriptions, IDs, due dates, projects, blocking activities, stage, style and any existing draft text or refinement instructions to Google. No inbox connection is used.

## Workflow

1. Import the workbook. Overdue uses the workbook's Today value. An open item due before that date qualifies. Switch Group by to see projects or people. Waiting items stay visible until their configured interval elapses.
2. In Person view, select Write email. Expand source items to see prior reminder counts and dates. A recipient's full eligible set spans projects even when the table is filtered. Choose a requester if several are involved.
3. Generate or type a draft. Friendly reminders identify what is due. Firm reminders ask for a delivery date. Escalations also need the configured CC and explain what the missing work holds up. The highest eligible stage applies. Tone changes affect style on the next explicit request.
4. Resolve workbook errors or review content warnings. Refine is optional. Skip keeps entered work pending. Drafts are saved automatically.
5. Select two rows in Drafts and click Compare to read and approve them individually. Bulk approval requires confirmation and excludes blocked entries. Mark received from item details to remove an item from Overdue.
6. Changes to source items can invalidate approval. Review the remaining items and edit or update the draft. A recipient with no eligible items has an inactive draft.

## Reliability and limits

TypeScript determines eligibility, sender choices, CC and stage. Gemini writes the subject, opening and request and returns ID and date pairs. Relay checks these against the workbook and builds factual item lines locally. Some unsupported wording is rejected. A human still needs to check the meaning, tone and unstated assumptions. A failed attempt leaves the draft unchanged and requires manual retry. See [evaluation results](EVALUATION.md).

This is a single-user prototype with one active workbook in `data/relay.sqlite`. Replacing it clears the working copy and drafts. Changes do not write back to Excel. Approval does not increment reminders sent. There is no authentication. Run locally.

## Verification

Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. Sample-specific tests skip unless RELAY_SAMPLE is set to the original workbook. Example in PowerShell:

```powershell
$env:RELAY_SAMPLE = (Resolve-Path '.\Project 1 sample data.xlsx').Path
npm.cmd test
```

The live evaluation is opt-in and uses API quota. See EVALUATION.md for details.

## Tools and Technologies

- **Frontend:** Next.js, React, TypeScript, Tailwind CSS
- **Backend:** Next.js API Routes, Node.js
- **Database:** SQLite, Drizzle ORM, better-sqlite3
- **AI Integration:** Google Gemini 3.1 Flash-Lite
- **Excel Processing:** ExcelJS
- **UI Components:** Radix UI, React DayPicker, Lucide Icons
- **Typography:** Inter via Fontsource
- **Testing:** Vitest, Playwright
- **Development Tools:** Git, ESLint, Prettier
- **AI-Assisted Development:** Codex, OpenAI Image Generation

Additional dependencies and versions are listed in `package.json` and `package-lock.json`.
