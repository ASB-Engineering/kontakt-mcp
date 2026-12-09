# kontakt-mcp

Official Model Context Protocol (MCP) server for [Kontakt](https://usekontakt.com).

Build, debug, and operate your Kontakt workspace directly from Cursor, Claude Code, Claude Desktop, or any MCP-compatible agent without opening a dashboard.

## Install

```bash
npx -y kontakt-mcp
```

### Cursor / Claude Code / Claude Desktop

```json
{
  "mcpServers": {
    "kontakt": {
      "command": "npx",
      "args": ["-y", "kontakt-mcp"],
      "env": {
        "KONTAKT_API_KEY": "pk_live_your_api_key"
      }
    }
  }
}
```

Generate a key in **Kontakt -> Settings -> API Keys**. Standard workspace API keys work across all tools; keys with explicit granular scopes only allow their configured permissions.

## Tools (26)

### Discover, Templates & Debug
- `kontakt_ping` - Check API key connectivity
- `kontakt_workspace_overview` - Connected WhatsApp/SMS/email/web channels, credits, active agents and journeys, open inbox counts
- `kontakt_list_templates` - List WhatsApp, email, and SMS templates with approval status and required variables
- `kontakt_create_template` - Create a WhatsApp, SMS, or email template (with optional `submit: true` to submit a WhatsApp template directly for approval)
- `kontakt_submit_template` - Submit an existing draft or rejected WhatsApp template to Meta / 360dialog / Infobip for approval
- `kontakt_search_customers` - Search customers by phone/email/user_id/query or fetch one customer with tags, consent, and recent events
- `kontakt_list_message_logs` - Inspect message delivery status and provider error codes

### Build & Test AI Agents
- `kontakt_list_agents` - List workspace AI agents, modes, and channel bindings
- `kontakt_upsert_agent` - Create or update an AI agent by slug (persona, mode, channels, fallback)
- `kontakt_upsert_skill` - Create or update AI agent skills (procedure markdown, permitted tools, knowledge sources) and mount/unmount them on agents (or list skills)
- `kontakt_add_knowledge` - Add a URL crawl or raw markdown/FAQ source to the AI knowledge base (or list sources)
- `kontakt_upsert_tool` - Create or update custom HTTP integration tools for AI agents (or list tools)
- `kontakt_test_agent` - Run an isolated playground turn against an agent and inspect its reply, routing, and audit trace

### Operate Inbox & Supervised Approvals
- `kontakt_list_conversations` - Filter inbox conversations by queue (`needs_you`, `follow_up`, `done`), status, or channel
- `kontakt_get_conversation` - Read a conversation's transcript and customer context
- `kontakt_reply_conversation` - Send a team reply over WhatsApp/email/SMS/web/social or update status (`open`, `resolved`, `snoozed`)
- `kontakt_review_ai_drafts` - List pending supervised AI reply drafts and approve (optionally edited) or reject them

### Journeys
- `kontakt_list_journeys` - List journeys with status and summary metrics
- `kontakt_create_journey` - Compile and save a new journey as a `draft` with a setup checklist
- `kontakt_toggle_journey` - Explicitly activate (with full graph validation) or pause a journey

### Messaging & Customers
- `kontakt_upsert_customer` - Create or update customer profiles, properties, and tags
- `kontakt_track_event` - Record customer events and trigger journeys
- `kontakt_send_whatsapp_template` - Send approved WhatsApp Marketing, Utility, or Authentication (OTP) templates (0% Kontakt markup on Direct Meta Cloud API)
- `kontakt_send_sms` - Send transactional or marketing SMS with carrier-approved sender IDs
- `kontakt_list_sms_senders` - Check SMS sender ID approval status per carrier network
- `kontakt_record_consent` - Record channel opt-in or opt-out

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `KONTAKT_API_KEY` | Yes | - | Workspace API key (`pk_live_...`) |
| `KONTAKT_API_BASE_URL` | No | `https://api.usekontakt.com/v1` | Override for self-hosted or staging environments |

## License

MIT
