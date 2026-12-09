#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const BASE_URL = (process.env.KONTAKT_API_BASE_URL || "https://api.usekontakt.com/v1").replace(/\/$/, "");
const API_KEY = process.env.KONTAKT_API_KEY || "";
const VERSION = "0.2.0";

function buildQuery(params: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      qs.set(k, String(v));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : "";
}

async function kontaktRequest(
  method: "GET" | "POST" | "PATCH",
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
    "User-Agent": `kontakt-mcp/${VERSION}`,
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
  version: VERSION,
});

// ============================================================================
// Loop 1: Discover & Debug
// ============================================================================

server.tool(
  "kontakt_ping",
  "Verify your KONTAKT_API_KEY and test connectivity to the Kontakt Public API (GET /v1/ping).",
  {},
  async () => asToolResult(await kontaktRequest("GET", "/ping")),
);

server.tool(
  "kontakt_workspace_overview",
  "Inspect the current Kontakt workspace: connected WhatsApp/SMS/email/web channels, plan and credit balance, active AI agents and journeys, and open inbox / pending AI review counts (GET /v1/workspace). Call this first when exploring a workspace.",
  {},
  async () => asToolResult(await kontaktRequest("GET", "/workspace")),
);

server.tool(
  "kontakt_list_templates",
  "List WhatsApp, email, and SMS templates with approval status, language, category, body preview, and required variables so you can send templates without guessing names or variable counts (GET /v1/templates).",
  {
    channel: z.enum(["whatsapp", "email", "sms"]).optional().describe("Filter by channel"),
    status: z.string().optional().describe("Filter by approval status, e.g. approved, pending, rejected"),
    search: z.string().optional().describe("Search by template name"),
    limit: z.number().int().min(1).max(100).optional(),
  },
  async (args) => asToolResult(await kontaktRequest("GET", `/templates${buildQuery(args)}`)),
);

server.tool(
  "kontakt_create_template",
  "Create a WhatsApp, SMS, or email message template (POST /v1/templates). For WhatsApp templates, provide category (marketing, utility, authentication), body with {{1}}/{{2}} placeholders, samples for each variable, and optionally set submit: true to submit directly to Meta/360dialog/Infobip for approval.",
  {
    name: z.string().min(3).max(128).describe("Template name (lowercase letters, numbers, underscores recommended for WhatsApp)"),
    channel: z.enum(["whatsapp", "sms", "email"]).optional().default("whatsapp"),
    category: z.enum(["marketing", "utility", "authentication"]).optional().describe("Required for WhatsApp templates"),
    language: z.string().optional().default("en").describe("Language code, e.g. en, en_US, en_GB"),
    body: z.string().min(1).describe("Message body text, e.g. 'Hi {{1}}, your order {{2}} shipped.'"),
    samples: z.array(z.string()).optional().describe("Ordered sample values for {{1}}, {{2}}, ... (required by Meta for approval)"),
    header: z.union([z.string(), z.record(z.unknown())]).optional().describe("Optional text header string or media header object { type: 'image'|'video'|'document', url }"),
    footer: z.string().max(60).optional().describe("Optional footer text (no variables allowed)"),
    buttons: z.array(z.record(z.unknown())).optional().describe("Optional up to 3 buttons (quick_reply, url, phone, copy_code, flow)"),
    subject: z.string().optional().describe("Email subject line when channel is email"),
    submit: z.boolean().optional().default(false).describe("When true for WhatsApp, submits immediately to Meta/provider for approval"),
    connection_id: z.string().uuid().optional().describe("Optional WhatsApp connection UUID when workspace has multiple numbers"),
  },
  async (args) => asToolResult(await kontaktRequest("POST", "/templates", args)),
);

server.tool(
  "kontakt_submit_template",
  "Submit an existing draft or rejected WhatsApp template to Meta / 360dialog / Infobip for approval (POST /v1/templates/{id}/submit).",
  {
    template_id: z.string().uuid().describe("Template UUID from kontakt_create_template or kontakt_list_templates"),
    connection_id: z.string().uuid().optional().describe("Optional WhatsApp connection UUID"),
  },
  async ({ template_id, connection_id }) =>
    asToolResult(
      await kontaktRequest(
        "POST",
        `/templates/${encodeURIComponent(template_id)}/submit`,
        connection_id ? { connection_id } : {},
      ),
    ),
);

server.tool(
  "kontakt_search_customers",
  "Look up a customer by ID (returning full profile, tags, consent, and recent events) or search customers by phone, email, user_id, or free-text query (GET /v1/customers or GET /v1/customers/{id}).",
  {
    customer_id: z.string().uuid().optional().describe("Exact Kontakt customer UUID to fetch profile + tags + consent + recent events"),
    q: z.string().optional().describe("Free-text search across name, email, phone, and user_id"),
    phone: z.string().optional().describe("Lookup by phone number"),
    email: z.string().optional().describe("Lookup by email address"),
    user_id: z.string().optional().describe("Lookup by external user_id"),
    limit: z.number().int().min(1).max(100).optional(),
  },
  async ({ customer_id, ...filters }) => {
    if (customer_id) {
      return asToolResult(await kontaktRequest("GET", `/customers/${encodeURIComponent(customer_id)}`));
    }
    return asToolResult(await kontaktRequest("GET", `/customers${buildQuery(filters)}`));
  },
);

server.tool(
  "kontakt_list_message_logs",
  "Inspect recent outbound and inbound message delivery logs, delivery statuses, and provider error codes to debug failed WhatsApp/SMS/email sends (GET /v1/messages/logs).",
  {
    channel: z.enum(["whatsapp", "sms", "email", "web", "instagram", "messenger"]).optional(),
    direction: z.enum(["outbound", "inbound"]).optional(),
    status: z.string().optional().describe("e.g. failed, delivered, sent, queued, skipped"),
    customer_id: z.string().uuid().optional(),
    conversation_id: z.string().uuid().optional(),
    search: z.string().optional(),
    limit: z.number().int().min(1).max(100).optional(),
  },
  async (args) => asToolResult(await kontaktRequest("GET", `/messages/logs${buildQuery(args)}`)),
);

// ============================================================================
// Loop 2: Build & Test AI Agents
// ============================================================================

server.tool(
  "kontakt_list_agents",
  "List all AI agents in the workspace along with their mode (autonomous/supervised/off), persona, active status, and channel bindings (GET /v1/ai/agents).",
  {},
  async () => asToolResult(await kontaktRequest("GET", "/ai/agents")),
);

server.tool(
  "kontakt_upsert_agent",
  "Create or update a Kontakt AI agent by slug — configure its name, persona/instructions, operating mode (autonomous, supervised, or off), channel bindings, and fallback behavior (POST /v1/ai/agents).",
  {
    name: z.string().optional().describe("Display name (required when creating a new agent)"),
    slug: z.string().optional().describe("Unique slug for upsert (auto-generated from name if omitted)"),
    description: z.string().optional().describe("Short summary of what this agent handles"),
    persona: z.string().optional().describe("Instructions, tone, rules, and guardrails for the agent"),
    mode: z.enum(["autonomous", "supervised", "off"]).optional().describe("supervised queues drafts for approval; autonomous replies directly"),
    channels: z.array(z.string()).optional().describe("Channel types to bind, e.g. [\"whatsapp\", \"web\"]"),
    fallback_behavior: z.enum(["handoff", "deflect", "silent"]).optional(),
    is_active: z.boolean().optional(),
  },
  async (args) => asToolResult(await kontaktRequest("POST", "/ai/agents", args)),
);

server.tool(
  "kontakt_upsert_skill",
  "Create or update a reusable AI agent skill (SOP/procedure markdown, permitted HTTP tools, knowledge sources) and mount or unmount it on workspace AI agents by slug (POST /v1/ai/skills). Pass list_only: true to list existing skills.",
  {
    list_only: z.boolean().optional().describe("If true, lists existing skills and their mounted agents via GET /v1/ai/skills"),
    agent_slug_filter: z.string().optional().describe("Optional filter when list_only is true to show skills mounted on one agent"),
    name: z.string().optional().describe("Human-readable skill name (required when creating)"),
    slug: z.string().optional().describe("Unique skill slug for upsert (auto-generated from name if omitted)"),
    description: z.string().optional().describe("When this skill should be triggered and what it achieves (required when creating)"),
    procedure_markdown: z.string().optional().describe("Step-by-step instructions / SOP the agent follows when running this skill (required when creating)"),
    type: z.enum(["conversational", "action", "background"]).optional(),
    auth_tier: z.enum(["public", "authenticated", "verified"]).optional(),
    permitted_tools: z.array(z.string()).optional().describe("Slugs of custom or platform tools this skill may invoke"),
    knowledge_source_ids: z.array(z.string().uuid()).optional().describe("Optional knowledge source UUIDs scoped to this skill"),
    agent_slugs: z.array(z.string()).optional().describe("Agent slugs to mount this skill onto, e.g. [\"order-support\"]"),
    unmount_agent_slugs: z.array(z.string()).optional().describe("Agent slugs to detach this skill from"),
    priority: z.number().int().optional().describe("Routing priority when mounted on an agent"),
    is_active: z.boolean().optional(),
    change_description: z.string().optional().describe("Optional version note recorded in skill history"),
  },
  async ({ list_only, agent_slug_filter, ...payload }) => {
    if (list_only) {
      return asToolResult(
        await kontaktRequest("GET", `/ai/skills${buildQuery({ agent_slug: agent_slug_filter })}`),
      );
    }
    return asToolResult(await kontaktRequest("POST", "/ai/skills", payload));
  },
);

server.tool(
  "kontakt_add_knowledge",
  "Add a website URL crawl or raw markdown/FAQ text to the AI knowledge base and queue it for indexing (POST /v1/ai/knowledge). Pass list_only: true to inspect existing knowledge sources instead.",
  {
    list_only: z.boolean().optional().describe("If true, lists existing knowledge sources via GET /v1/ai/knowledge"),
    name: z.string().optional().describe("Source title, e.g. Pricing FAQ or Help Center Docs (required when adding)"),
    url: z.string().url().optional().describe("Public http(s) URL to crawl"),
    raw_text: z.string().optional().describe("Raw markdown or plain-text FAQ/policy content"),
    sensitivity: z.enum(["public", "internal", "restricted"]).optional(),
    max_pages: z.number().int().min(1).max(50).optional().describe("Max pages to crawl when url is provided"),
  },
  async ({ list_only, ...payload }) => {
    if (list_only) {
      return asToolResult(await kontaktRequest("GET", "/ai/knowledge"));
    }
    return asToolResult(await kontaktRequest("POST", "/ai/knowledge", payload));
  },
);

server.tool(
  "kontakt_upsert_tool",
  "Create or update a custom HTTP integration tool that Kontakt AI agents can call during customer conversations, e.g. order lookup, refund check, or booking API (POST /v1/ai/tools). Pass list_only: true to inspect existing tools.",
  {
    list_only: z.boolean().optional().describe("If true, lists existing HTTP tools via GET /v1/ai/tools"),
    name: z.string().optional().describe("Human-readable tool name (required when creating)"),
    slug: z.string().optional().describe("Unique tool slug for upsert"),
    description: z.string().optional().describe("Clear description telling the AI when to call this tool"),
    endpoint_url: z.string().url().optional().describe("HTTPS endpoint to invoke"),
    http_method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional(),
    auth_type: z.enum(["none", "bearer", "api_key", "basic", "oauth2"]).optional(),
    auth_config: z.record(z.unknown()).optional().describe("Credentials encrypted at rest, e.g. { token: \"...\" }"),
    headers: z.record(z.string()).optional(),
    input_schema: z.record(z.unknown()).optional().describe("JSON Schema describing the arguments the AI should supply"),
    timeout_ms: z.number().int().min(1000).max(30000).optional(),
    is_active: z.boolean().optional(),
  },
  async ({ list_only, ...payload }) => {
    if (list_only) {
      return asToolResult(await kontaktRequest("GET", "/ai/tools"));
    }
    return asToolResult(await kontaktRequest("POST", "/ai/tools", payload));
  },
);

server.tool(
  "kontakt_test_agent",
  "Send a test message to an AI agent in an isolated playground session and inspect its reply, routing decision, and audit trace before going live (POST /v1/ai/agents/{slug}/test).",
  {
    slug: z.string().min(1).describe("Agent slug from kontakt_list_agents or kontakt_upsert_agent"),
    message: z.string().min(1).describe("Simulated customer message"),
    session_id: z.string().uuid().optional().describe("Pass previous session_id to continue a multi-turn test conversation"),
  },
  async ({ slug, ...payload }) =>
    asToolResult(await kontaktRequest("POST", `/ai/agents/${encodeURIComponent(slug)}/test`, payload)),
);

// ============================================================================
// Loop 3: Operate Inbox & Supervised Approvals
// ============================================================================

server.tool(
  "kontakt_list_conversations",
  "List inbox conversations filtered by queue (needs_you, follow_up, done, all), status, channel, or customer (GET /v1/conversations).",
  {
    queue: z.enum(["all", "needs_you", "follow_up", "done"]).optional().describe("needs_you = open threads needing human attention"),
    status: z.enum(["open", "resolved", "snoozed"]).optional(),
    channel: z.string().optional().describe("e.g. whatsapp, email, web, instagram, messenger, sms"),
    customer_id: z.string().uuid().optional(),
    limit: z.number().int().min(1).max(100).optional(),
  },
  async (args) => asToolResult(await kontaktRequest("GET", `/conversations${buildQuery(args)}`)),
);

server.tool(
  "kontakt_get_conversation",
  "Read a conversation's chronological message transcript and full customer profile context (GET /v1/conversations/{id}).",
  {
    conversation_id: z.string().uuid().describe("Conversation UUID"),
    limit: z.number().int().min(1).max(100).optional().describe("Number of recent messages to return (default 30)"),
  },
  async ({ conversation_id, limit }) =>
    asToolResult(await kontaktRequest("GET", `/conversations/${encodeURIComponent(conversation_id)}${buildQuery({ limit })}`)),
);

server.tool(
  "kontakt_reply_conversation",
  "Send a team reply inside an open inbox conversation (delivering over WhatsApp/email/SMS/web/social) and/or update its status (open, resolved, snoozed).",
  {
    conversation_id: z.string().uuid().describe("Conversation UUID"),
    text: z.string().optional().describe("Reply text to send to the customer"),
    resolve: z.boolean().optional().describe("Set true to mark the conversation resolved immediately after sending"),
    status: z.enum(["open", "resolved", "snoozed"]).optional().describe("Update status without sending a message when text is omitted"),
  },
  async ({ conversation_id, text, resolve, status }) => {
    const id = encodeURIComponent(conversation_id);
    if (text && text.trim()) {
      return asToolResult(await kontaktRequest("POST", `/conversations/${id}/reply`, { text, resolve: resolve === true }));
    }
    if (status) {
      return asToolResult(await kontaktRequest("PATCH", `/conversations/${id}`, { status }));
    }
    throw new Error("Provide text to send a reply, or status (open/resolved/snoozed) to update conversation state.");
  },
);

server.tool(
  "kontakt_review_ai_drafts",
  "List pending supervised-mode AI reply drafts (GET /v1/ai/reviews), OR approve (with optional edited_response) / reject a specific draft by review_id (POST /v1/ai/reviews/{id}/decision).",
  {
    review_id: z.string().uuid().optional().describe("When provided with decision, approves or rejects this draft"),
    decision: z.enum(["approve", "reject"]).optional().describe("Required when review_id is provided"),
    edited_response: z.string().optional().describe("Optional replacement text when approving a draft"),
    reason: z.string().optional().describe("Optional reason when rejecting a draft"),
    status: z.enum(["pending", "approved", "edited", "rejected"]).optional().describe("Filter when listing drafts (default pending)"),
    limit: z.number().int().min(1).max(100).optional(),
  },
  async ({ review_id, decision, edited_response, reason, status, limit }) => {
    if (review_id) {
      if (!decision) throw new Error("decision ('approve' or 'reject') is required when review_id is provided.");
      return asToolResult(
        await kontaktRequest("POST", `/ai/reviews/${encodeURIComponent(review_id)}/decision`, {
          decision,
          edited_response,
          reason,
        }),
      );
    }
    return asToolResult(await kontaktRequest("GET", `/ai/reviews${buildQuery({ status, limit })}`));
  },
);

// ============================================================================
// Loop 4: Journeys
// ============================================================================

server.tool(
  "kontakt_list_journeys",
  "List workspace journeys with status (draft, active, paused) and live summary metrics (GET /v1/journeys).",
  {
    status: z.enum(["draft", "active", "paused", "archived"]).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  },
  async (args) => asToolResult(await kontaktRequest("GET", `/journeys${buildQuery(args)}`)),
);

server.tool(
  "kontakt_create_journey",
  "Create a multi-step event or audience journey (POST /v1/journeys). Always saved as a draft first with a plain-language summary and setup checklist — call kontakt_toggle_journey to activate.",
  {
    name: z.string().min(1).describe("Journey name"),
    description: z.string().optional(),
    trigger: z.record(z.unknown()).describe("Trigger object, e.g. { type: \"event\", event_name: \"checkout_abandoned\" }"),
    steps: z.array(z.record(z.unknown())).min(1).describe("Ordered step definitions, e.g. [{ type: \"wait\", duration: 1, unit: \"hours\" }, { type: \"send\", channel: \"whatsapp\", template_id: \"...\" }]"),
    goal: z.record(z.unknown()).optional(),
    entry_policy: z.record(z.unknown()).optional(),
    exit_rules: z.record(z.unknown()).optional(),
  },
  async (args) => asToolResult(await kontaktRequest("POST", "/journeys", args)),
);

server.tool(
  "kontakt_toggle_journey",
  "Explicitly activate (with full graph validation) or pause an existing journey by ID (POST /v1/journeys/{id}/status).",
  {
    journey_id: z.string().uuid().describe("Journey UUID"),
    action: z.enum(["activate", "pause"]).describe("Action to perform"),
  },
  async ({ journey_id, action }) =>
    asToolResult(await kontaktRequest("POST", `/journeys/${encodeURIComponent(journey_id)}/status`, { action })),
);

// ============================================================================
// Messaging, Ingestion & Growth
// ============================================================================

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
  "Record a customer event and trigger matching multi-channel Kontakt journeys (POST /v1/events).",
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
    template: z.string().min(1).describe("Approved WhatsApp template name (call kontakt_list_templates to discover)"),
    phone: z.string().optional().describe("Recipient phone number in E.164 format"),
    user_id: z.string().optional(),
    email: z.string().email().optional(),
    language: z.string().optional().describe("Template language code, e.g. en or en_GB"),
    variables: z.array(z.string()).optional().describe("Ordered body variables; for authentication OTP templates pass [\"482910\"]"),
    from: z.string().optional().describe("Optional WhatsApp number, phone number ID, or connection UUID"),
    when_human_live: z.enum(["skip", "send"]).optional(),
    idempotency_key: z.string().optional(),
  },
  async ({ idempotency_key, ...payload }) =>
    asToolResult(await kontaktRequest("POST", "/messages/whatsapp", { ...payload, idempotency_key }, idempotency_key)),
);

server.tool(
  "kontakt_send_sms",
  "Send a transactional or marketing SMS using carrier-approved sender IDs (POST /v1/messages/sms).",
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
  "List registered SMS sender IDs and their per-network carrier approval status (GET /v1/sms/senders).",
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

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("kontakt-mcp fatal error:", err);
  process.exit(1);
});
