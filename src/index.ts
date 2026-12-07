#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const BASE_URL = (process.env.KONTAKT_API_BASE_URL || "https://api.usekontakt.com/v1").replace(/\/$/, "");
const API_KEY = process.env.KONTAKT_API_KEY || "";

async function kontaktRequest(
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<unknown> {
  if (!API_KEY) {
    throw new Error("KONTAKT_API_KEY environment variable is required. Generate a key in Kontakt Settings -> API Keys.");
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${API_KEY}`,
    "Content-Type": "application/json",
    "User-Agent": "kontakt-mcp/0.1.0",
  };
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    // leave raw text
  }

  if (!res.ok) {
    throw new Error(`Kontakt API ${method} ${path} failed (HTTP ${res.status}): ${typeof parsed === "string" ? parsed : JSON.stringify(parsed)}`);
  }

  return parsed;
}

function asToolResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

const server = new McpServer({
  name: "kontakt-mcp",
  version: "0.1.0",
});

server.tool(
  "kontakt_ping",
  "Verify your KONTAKT_API_KEY and test connectivity to the Kontakt Public API (/v1/ping).",
  {},
  async () => asToolResult(await kontaktRequest("GET", "/ping")),
);

server.tool(
  "kontakt_upsert_customer",
  "Create or update a customer profile in Kontakt (POST /v1/customers) with user_id, email, phone (E.164), traits, and tags.",
  {
    user_id: z.string().optional().describe("Your system's external user ID"),
    email: z.string().email().optional().describe("Customer email address"),
    phone: z.string().optional().describe("Phone number in E.164 format, e.g. +2348031234567"),
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    properties: z.record(z.unknown()).optional().describe("Custom attributes to store on the profile"),
    tags: z.array(z.string()).optional().describe("Tags to attach to the customer"),
  },
  async (args) => asToolResult(await kontaktRequest("POST", "/customers", args)),
);

server.tool(
  "kontakt_track_event",
  "Record a customer event and trigger matching multi-channel Kontakt journeys (POST /v1/events). Useful for Braze/MoEngage/Customer.io two-way AI WhatsApp triggers, drop-off recovery, and lifecycle events.",
  {
    event: z.string().min(1).describe("Event name, e.g. checkout_abandoned or kyc_dropped_off"),
    user_id: z.string().optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    traits: z.record(z.unknown()).optional().describe("Profile traits updated alongside the event"),
    properties: z.record(z.unknown()).optional().describe("Event payload properties available in journeys"),
    upsert_customer: z.boolean().optional().default(true),
    idempotency_key: z.string().optional().describe("Deduplication key so retries never fire twice"),
  },
  async ({ idempotency_key, ...payload }) =>
    asToolResult(await kontaktRequest("POST", "/events", { ...payload, idempotency_key }, idempotency_key)),
);

server.tool(
  "kontakt_send_whatsapp_template",
  "Send an approved WhatsApp Marketing, Utility, or Authentication (OTP) template via Direct Meta Cloud API ($0 Kontakt markup), 360dialog, or Infobip (POST /v1/messages/whatsapp).",
  {
    template: z.string().min(1).describe("Approved WhatsApp template name"),
    phone: z.string().optional().describe("Recipient phone number in E.164 format"),
    user_id: z.string().optional(),
    email: z.string().email().optional(),
    language: z.string().optional().describe("Template language code, e.g. en or en_GB"),
    variables: z.array(z.string()).optional().describe("Ordered body variables; for authentication OTP templates pass [\"482910\"] and Kontakt auto-fills the OTP button"),
    from: z.string().optional().describe("Optional WhatsApp number, phone number ID, or connection UUID"),
    when_human_live: z.enum(["skip", "send"]).optional(),
    idempotency_key: z.string().optional(),
  },
  async ({ idempotency_key, ...payload }) =>
    asToolResult(await kontaktRequest("POST", "/messages/whatsapp", { ...payload, idempotency_key }, idempotency_key)),
);

server.tool(
  "kontakt_send_sms",
  "Send a transactional or marketing SMS using carrier-approved sender IDs (POST /v1/messages/sms). Supports automatic Africa/Nigeria per-network sender selection.",
  {
    text: z.string().min(1).max(1600).describe("Plain-text SMS body"),
    phone: z.string().optional().describe("Recipient phone in E.164 format"),
    user_id: z.string().optional(),
    email: z.string().email().optional(),
    purpose: z.enum(["transactional", "marketing"]).optional().describe("Transactional for OTP/alerts; marketing for promos"),
    from: z.string().optional().describe("Optional registered sender ID name or UUID from kontakt_list_sms_senders"),
    track_clicks: z.boolean().optional().default(false),
    idempotency_key: z.string().optional(),
  },
  async ({ idempotency_key, ...payload }) =>
    asToolResult(await kontaktRequest("POST", "/messages/sms", { ...payload, idempotency_key }, idempotency_key)),
);

server.tool(
  "kontakt_list_sms_senders",
  "List registered SMS sender IDs and their per-network carrier approval status (e.g. MTN, Airtel, Glo, 9mobile) via GET /v1/sms/senders.",
  {},
  async () => asToolResult(await kontaktRequest("GET", "/sms/senders")),
);

server.tool(
  "kontakt_record_consent",
  "Record per-channel marketing opt-in or opt-out for a customer (POST /v1/consent).",
  {
    channel: z.enum(["whatsapp", "sms", "email", "push"]).describe("Messaging channel"),
    status: z.enum(["opted_in", "opted_out"]).describe("Consent status"),
    user_id: z.string().optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    source: z.string().optional().describe("Where consent was captured, e.g. checkout_form"),
  },
  async (args) => asToolResult(await kontaktRequest("POST", "/consent", args)),
);

server.tool(
  "kontakt_track_order",
  "Record an ecommerce order for 7-day WhatsApp/AI revenue attribution and post-purchase journeys (POST /v1/orders).",
  {
    external_order_id: z.string().min(1).describe("Your store's unique order ID"),
    total: z.number().describe("Order total amount"),
    currency: z.string().default("USD").describe("3-letter ISO currency code"),
    user_id: z.string().optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    status: z.string().optional().describe("Order status, e.g. paid, fulfilled, refunded"),
    items: z.array(z.record(z.unknown())).optional(),
  },
  async (args) => asToolResult(await kontaktRequest("POST", "/orders", args)),
);

server.tool(
  "kontakt_get_wallet",
  "Fetch a customer's loyalty/store-credit wallet balance in Kontakt (GET /v1/customers/{id}/wallet).",
  {
    customer_id: z.string().uuid().describe("Kontakt customer UUID"),
  },
  async ({ customer_id }) =>
    asToolResult(await kontaktRequest("GET", `/customers/${encodeURIComponent(customer_id)}/wallet`)),
);

server.tool(
  "kontakt_validate_code",
  "Validate a promo or reward code issued by a Kontakt campaign (POST /v1/codes/validate).",
  {
    code: z.string().min(1).describe("Promo or reward code string"),
    customer_id: z.string().uuid().optional(),
    redeem: z.boolean().optional().default(false).describe("Set true to mark the code as redeemed"),
  },
  async (args) => asToolResult(await kontaktRequest("POST", "/codes/validate", args)),
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("kontakt-mcp fatal error:", err);
  process.exit(1);
});
