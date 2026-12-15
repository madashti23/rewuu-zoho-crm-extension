# Rewuu Feedback Forms for Zoho CRM

**Rewuu** is **AI customer feedback software** that turns static questions into natural, focused customer conversations. This zero-dependency Zoho CRM Detail View widget lets sales and customer teams manage **Rewuu Feedback Forms** directly from Leads, Contacts, and Deals.

## Features

- **Connect with your Rewuu API key**: Store your key in browser `localStorage` or load it from the Zoho CRM organization variable `rewuu_api_key`.
- **Context-aware form creation**: Automatically prefill form names and purposes from the active Zoho CRM Lead, Contact, or Deal.
- **One-click share links**: List existing **Rewuu Feedback Forms**, copy share links, or open forms directly on `https://rewuu.com`.
- **Recent customer conversations**: Review recent customer responses inside Zoho CRM without switching tabs.
- **Strict origin safety**: All API requests target `https://rewuu.com/api/rest/v1` and all external links are validated against `https://rewuu.com`.

## Project Structure

```
rewuu-zoho-crm-extension/
├── plugin-manifest.json
├── app/
│   ├── api.js
│   ├── widget.html
│   ├── widget.css
│   └── widget.js
├── scripts/
│   └── wording-scan.mjs
├── test/
│   └── extension.test.mjs
├── MARKETPLACE_LISTING.md
├── README.md
└── LICENSE
```

## Local Development & Verification

```bash
# Run unit and package tests
node --test

# Run brand and wording compliance scan
node scripts/wording-scan.mjs

# Build the Zoho CRM widget package
npm run package
```

## Packaging for Zoho CRM

Upload `dist/rewuu-zoho-crm-widget-1.0.0.zip` (containing `plugin-manifest.json` and `app/`) in Zoho Developer / Zoho CRM Setup → Developer Space → Widgets.

## License

MIT — see [LICENSE](./LICENSE).
