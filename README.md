# Kontakt MCP Server (`kontakt-mcp`)

Official open-source **Model Context Protocol (MCP)** server for **[Kontakt](https://usekontakt.com)** (by Route Communications Limited), the customer engagement and AI agent platform for WhatsApp (Direct Meta Cloud API with **$0 Kontakt markup**), SMS, email, web chat, visual journeys, and a shared Forever-Thread inbox.

Connect Claude Desktop, Cursor, Claude Code, Windsurf, or any MCP-compatible AI agent to your Kontakt workspace to send WhatsApp templates and OTPs, send carrier-approved SMS, trigger multi-channel journeys, upsert customers, check Africa/Nigeria SMS sender ID approvals, record consent, track orders, and validate reward codes.

## Features and Exposed Tools

All 10 tools map directly to Kontakt's [Public REST API (`/v1`)](https://usekontakt.com/docs/developers/api-reference) ([OpenAPI 3.0 Spec](https://api.usekontakt.com/v1/docs/spec.json)):

| Tool | Endpoint | Description |
| --- | --- | --- |
| `kontakt_ping` | `GET /v1/ping` | Verify API key and connectivity |
| `kontakt_upsert_customer` | `POST /v1/customers` | Create or update customer profile, traits, and tags |
| `kontakt_track_event` | `POST /v1/events` | Track event with idempotency and trigger visual journeys or two-way AI follow-ups |
| `kontakt_send_whatsapp_template` | `POST /v1/messages/whatsapp` | Send approved Marketing, Utility, or Authentication OTP WhatsApp templates (Direct Meta 0% markup, 360dialog, Infobip) |
| `kontakt_send_sms` | `POST /v1/messages/sms` | Send transactional or marketing SMS using registered sender IDs |
| `kontakt_list_sms_senders` | `GET /v1/sms/senders` | Inspect registered SMS sender IDs with per-network approval status (MTN, Airtel, Glo, 9mobile) |
| `kontakt_record_consent` | `POST /v1/consent` | Record per-channel opt-in or opt-out |
| `kontakt_track_order` | `POST /v1/orders` | Record ecommerce order for 7-day revenue attribution |
| `kontakt_get_wallet` | `GET /v1/customers/{id}/wallet` | Read customer loyalty wallet balance |
| `kontakt_validate_code` | `POST /v1/codes/validate` | Validate or redeem campaign promo or reward codes |

## Quickstart

### 1. Get a Kontakt API Key

Sign up free (30-day trial, no card required, plus $0/month Pay as you go fallback) at [usekontakt.com/signup](https://usekontakt.com/signup) and generate a key under **Settings -> API Keys**. Every plan includes the full `/v1` API with no tier gates.

### 2. Configure in Cursor, Claude Desktop, or Windsurf (`npx`)

Add this entry to `~/.cursor/mcp.json`, `claude_desktop_config.json`, or your MCP client settings:

```json
{
  "mcpServers": {
    "kontakt": {
      "command": "npx",
      "args": ["-y", "kontakt-mcp"],
      "env": {
        "KONTAKT_API_KEY": "pk_live_your_key",
        "KONTAKT_API_BASE_URL": "https://api.usekontakt.com/v1"
      }
    }
  }
}
```

### Or build from source

```bash
git clone https://github.com/ASB-Engineering/kontakt-mcp.git
cd kontakt-mcp
npm install
npm run build
```

Then point your MCP config `"command"` to `"node"` and `"args"` to `["/absolute/path/to/kontakt-mcp/dist/index.js"]`.

## Why teams use Kontakt with AI agents

- **Zero-markup Direct Meta Cloud API:** Free on Trial, Pay as you go ($0/month), and every paid plan. See [usekontakt.com/whatsapp-pricing](https://usekontakt.com/whatsapp-pricing) and live JSON pricing at [usekontakt.com/pricing.json](https://usekontakt.com/pricing.json).
- **Two-way WhatsApp AI layer for Braze, MoEngage, and Customer.io:** Keep your campaign tool for email and triggers, and let Kontakt handle open-ended two-way WhatsApp replies plus shared inbox handoff.
- **Node.js starter templates:** See [kontakt-whatsapp-ai-starters](https://github.com/ASB-Engineering/kontakt-whatsapp-ai-starters) for runnable WhatsApp OTP, Braze/MoEngage/Customer.io bridges, and custom HTTP AI tool servers.

## License

MIT
