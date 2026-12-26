// Open Agentic Web runtime (skeleton): loads agent-manifest.json + network
// definition, validates the graph, runs the front agent in the browser.
// No key configured -> built-in rule-based responder. Visitor may configure
// any OpenAI-compatible provider/key (BYOK); the key stays in this browser.
export async function loadNetwork(base = ".") {
  const manifest = await (await fetch(`${base}/agent-manifest.json`)).json();
  const net = manifest.networks[0];
  const def = await (await fetch(`${base}/${net.definition}`)).json();
  const names = new Set(def.tools.map((t) => t.name));
  if (!names.has(net.front_agent)) throw new Error("front agent missing");
  for (const t of def.tools)
    for (const ref of t.tools || [])
      if (typeof ref === "string" && !names.has(ref) && !ref.startsWith("http"))
        throw new Error(`unknown agent reference: ${ref}`);
  return { manifest, net, def };
}

const ROUTES = [
  [/quality|inspect|check|defect/i, "quality_checker",
   "Quality plan: count cartons, sample appearance/function, verify packaging & labels, and get photo/video evidence before paying the balance. Tell me the product and quantity and I'll tailor the checklist."],
  [/ship|freight|logistic|delivery|sea|air/i, "logistics_planner",
   "Logistics: goods consolidate at a Yiwu warehouse, then sea (cheapest, slow), air or express. A forwarder needs carton size/weight, HS code and destination port. Share those and I'll outline options — exact rates need a live quote."],
  [/price|cost|quote|moq|supplier|buy|find|product/i, "product_finder",
   "I can map that to the right Yiwu market district and supplier type. To get a real quote I need: product photo/spec, quantity, target price, destination country. Prices are never guessed — they come from a market check."],
];

export function runLocal(def, text) {
  for (const [re, agent, reply] of ROUTES)
    if (re.test(text)) return { agent, reply };
  return { agent: def.metadata.front_agent,
    reply: "Welcome to the Yiwu Sourcing Desk. Tell me what product you want, quantity, target price and destination country — I'll route you to product finding, quality inspection, or logistics planning." };
}

export async function runBYOK(def, text, cfg) {
  const front = def.tools.find((t) => t.name === def.metadata.front_agent);
  const r = await fetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
    body: JSON.stringify({ model: cfg.model, messages: [
      { role: "system", content: front.instructions +
        "\nSpecialists: " + def.tools.slice(1).map((t) => `${t.name}: ${t.function.description}`).join("; ") },
      { role: "user", content: text }] }),
  });
  if (!r.ok) throw new Error(`provider ${r.status}`);
  const j = await r.json();
  return { agent: front.name, reply: j.choices[0].message.content };
}
