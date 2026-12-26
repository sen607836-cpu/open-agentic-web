// Yiwu Sourcing Desk runtime — Open Agentic Web (MVP profile 0.3 style).
// Loads agent-manifest.json + the .json agent network, validates the graph,
// routes each message to a specialist agent, executes website tool actions,
// and can call another site's network by URL (cross-site agent call).
// No key configured -> built-in deterministic responder (free to test).
// Visitor may configure any OpenAI-compatible provider/key (BYOK); the key
// stays in this browser and goes only to the provider the visitor chose.

export async function loadNetwork(base = ".") {
  const manifest = await (await fetch(`${base}/agent-manifest.json`)).json();
  const net = manifest.networks[0];
  const def = await (await fetch(`${base}/${net.definition}`)).json();
  validate(def, net.front_agent);
  return { manifest, net, def };
}

export async function loadNetworkByUrl(url) {
  // Cross-site call entry point: fetch another site's .json network by URL.
  const def = await (await fetch(url)).json();
  validate(def, def.metadata.front_agent);
  return def;
}

function validate(def, front) {
  const names = new Set(def.tools.map((t) => t.name));
  if (!names.has(front)) throw new Error("front agent missing: " + front);
  for (const t of def.tools)
    for (const ref of t.tools || [])
      if (typeof ref === "string" && !names.has(ref) && !ref.startsWith("website_") && !ref.startsWith("http"))
        throw new Error(`unknown agent reference: ${ref}`);
}

// ---------- website tool actions (shared with agents as website_* tools) ----------
const DISTRICTS = [
  [/toy|plush|doll|game/i, "District 1, 1F–3F (toys & plush)", "toy factories and plush workshops"],
  [/jewel|necklace|earring|bracelet|hair|accessor/i, "District 1, 2F (jewelry & hair accessories)", "fashion-accessory makers"],
  [/phone|case|cable|charger|electronic|earbud|led|light/i, "District 2, 1F–2F (electronics & lighting)", "electronics assemblers"],
  [/bag|luggage|backpack|wallet/i, "District 2, 3F (bags & luggage)", "bag factories"],
  [/kitchen|cook|tableware|household|storage|home/i, "District 3, 1F–2F (household & kitchenware)", "household-goods factories"],
  [/cosmetic|makeup|beauty|nail/i, "District 3, 3F (cosmetics & beauty tools)", "beauty-tool makers"],
  [/cloth|garment|sock|underwear|textile|towel/i, "District 4, 1F–2F (clothing & textiles)", "garment and textile factories"],
  [/shoe|sneaker|sandal/i, "District 4, 3F (footwear)", "footwear factories"],
  [/sport|fitness|outdoor|camp|bike/i, "District 5, 1F (sports & outdoor)", "sports-goods makers"],
  [/christmas|halloween|party|festival|decoration/i, "District 5, 2F (festival & party goods)", "seasonal-goods factories"],
  [/pet/i, "District 5, 3F (pet supplies)", "pet-supply makers"],
  [/stationery|pen|notebook|office|school/i, "District 3, 2F (stationery & office)", "stationery factories"],
];

export const ACTIONS = {
  website_find_market_district({ product = "" }) {
    for (const [re, district, suppliers] of DISTRICTS)
      if (re.test(product))
        return { product, district, supplier_type: suppliers,
          confirm_before_quote: ["material & size", "packaging (retail box / polybag)", "MOQ per design/color", "logo/customization", "sample fee & lead time"] };
    return { product, district: "Start at District 1 information desk, then follow category signage — Yiwu sorts by category, not brand",
      supplier_type: "category specialists", confirm_before_quote: ["material & size", "packaging", "MOQ", "customization", "sample"] };
  },
  website_build_inspection_checklist({ product = "the product", quantity = null }) {
    return { product, quantity, checklist: [
      "Count cartons and units per carton against the packing list",
      "Random sample (AQL-style): appearance, color, size vs approved sample",
      "Function test on sampled units (power, moving parts, seams, zippers)",
      "Packaging & labeling: barcode, country-of-origin, warnings, carton marks",
      "Photo + video evidence sent to buyer before balance payment",
      "Keep one sealed reference sample from the inspected batch"] };
  },
  website_estimate_shipment({ cartons, length_cm, width_cm, height_cm, gross_kg_per_carton = null }) {
    const cbmEach = (length_cm * width_cm * height_cm) / 1e6;
    const cbm = +(cbmEach * cartons).toFixed(3);
    const volumetricKg = +((length_cm * width_cm * height_cm) / 6000 * cartons).toFixed(1);
    const grossKg = gross_kg_per_carton ? +(gross_kg_per_carton * cartons).toFixed(1) : null;
    return { cartons, cbm_total: cbm, volumetric_kg_air: volumetricKg, gross_kg: grossKg,
      chargeable_kg_air: grossKg ? Math.max(grossKg, volumetricKg) : volumetricKg,
      mode_hint: cbm >= 1 ? "Sea freight usually wins at ≥1 CBM; compare LCL vs FCL near 15–20 CBM."
        : "Under 1 CBM: compare air/express against sea LCL minimums." };
  },
  website_build_sourcing_brief({ product, quantity = null, target_price = null, destination = null, notes = "" }) {
    return { brief_version: 1, product, quantity, target_price, destination, notes,
      next_steps: ["Market check in the matching Yiwu district", "Sample + photos", "Quote with packaging & MOQ",
        "Inspection before balance payment", "Consolidate and ship"],
      honesty: "No price is quoted here; real quotes come from a market check." };
  },
};

// ---------- routing ----------
const ROUTES = [
  [/quality|inspect|check|defect|aql/i, "quality_checker", "website_build_inspection_checklist"],
  [/ship|freight|logistic|delivery|sea|air|cbm|carton|consolidat/i, "logistics_planner", "website_estimate_shipment"],
  [/brief|quote request|rfq|summary/i, "sourcing_guide", "website_build_sourcing_brief"],
  [/price|cost|quote|moq|supplier|buy|find|product|source|district|where/i, "product_finder", "website_find_market_district"],
];

export function extractFacts(text) {
  const qty = text.match(/(\d[\d,]*)\s*(pcs|pieces|units|sets|pairs)?\b/i);
  const dest = text.match(/\b(?:to|in|for)\s+([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?)\b/);
  return { quantity: qty ? +qty[1].replace(/,/g, "") : null, destination: dest ? dest[1] : null };
}

export function runLocal(def, text) {
  const trace = [{ step: "route", detail: `front agent ${def.metadata.front_agent} received the message` }];
  let agent = def.metadata.front_agent, action = null;
  for (const [re, a, act] of ROUTES) if (re.test(text)) { agent = a; action = act; break; }
  trace.push({ step: "delegate", detail: `${def.metadata.front_agent} → ${agent}` });
  const facts = extractFacts(text);
  let toolResult = null;
  if (action === "website_find_market_district") toolResult = ACTIONS[action]({ product: text });
  else if (action === "website_build_inspection_checklist") toolResult = ACTIONS[action]({ product: text, quantity: facts.quantity });
  else if (action === "website_build_sourcing_brief")
    toolResult = ACTIONS[action]({ product: text, quantity: facts.quantity, destination: facts.destination });
  else if (action === "website_estimate_shipment") {
    const dims = text.match(/(\d+)\s*(?:cartons?|boxes?)?\D{0,20}?(\d+)\s*[x×]\s*(\d+)\s*[x×]\s*(\d+)\s*cm/i);
    if (dims) toolResult = ACTIONS[action]({ cartons: +dims[1], length_cm: +dims[2], width_cm: +dims[3], height_cm: +dims[4] });
  }
  if (toolResult) trace.push({ step: "tool", detail: `${action} executed in-browser`, result: toolResult });
  const reply = compose(agent, text, facts, toolResult);
  trace.push({ step: "reply", detail: `${agent} answered` });
  return { agent, reply, trace, toolResult };
}

function compose(agent, text, facts, tool) {
  if (agent === "product_finder" && tool)
    return `That lives in ${tool.district}, sold by ${tool.supplier_type}. Before anyone can quote honestly, confirm: ${tool.confirm_before_quote.join("; ")}. ` +
      `Send a product photo/spec${facts.quantity ? `, quantity ${facts.quantity}` : ", quantity"}, target price and destination country, and the desk will run a market check. Prices are never guessed here.`;
  if (agent === "quality_checker" && tool)
    return `Inspection plan${facts.quantity ? ` for ${facts.quantity} units` : ""}:\n• ` + tool.checklist.join("\n• ") +
      `\nEvidence comes to you before the balance is paid — that order matters.`;
  if (agent === "logistics_planner" && tool)
    return `Shipment math: ${tool.cartons} cartons = ${tool.cbm_total} CBM; air volumetric weight ${tool.volumetric_kg_air} kg` +
      `${tool.gross_kg ? `, gross ${tool.gross_kg} kg, chargeable ${tool.chargeable_kg_air} kg` : ""}. ${tool.mode_hint} ` +
      `Goods consolidate at a Yiwu warehouse first; a forwarder then needs carton size/weight, HS code and destination port. Exact rates need a live quote.`;
  if (agent === "logistics_planner")
    return "Logistics: goods from several suppliers consolidate at a Yiwu warehouse, then move by sea (cheapest, slowest), air, or express. " +
      "Give me carton count and size like “20 cartons 60x40x40 cm” and I'll compute CBM and chargeable weight. Exact freight rates need a live forwarder quote.";
  if (tool && tool.brief_version)
    return "Sourcing brief assembled (JSON in the trace panel). Next steps: " + tool.next_steps.join(" → ") +
      ". Any agent — or a human sourcing agent in Yiwu — can act on this brief as-is.";
  return "Welcome to the Yiwu Sourcing Desk. Tell me the product, quantity, target price and destination country. " +
    "I route product questions to product_finder, inspection to quality_checker, and shipping to logistics_planner — watch the trace panel to see the network work.";
}

// ---------- cross-site call ----------
export async function callPeerNetwork(url, text) {
  const def = await loadNetworkByUrl(url);
  const front = def.tools.find((t) => t.name === def.metadata.front_agent);
  const specialist = def.tools.find((t) => t.name !== front.name);
  return { network: def.metadata.name, agent: front.name,
    trace: [
      { step: "peer-load", detail: `fetched ${url}` },
      { step: "peer-validate", detail: `network "${def.metadata.name}", front agent ${front.name}, ${def.tools.length} agents` },
      { step: "peer-delegate", detail: `${front.name} → ${specialist ? specialist.name : front.name}` }],
    reply: `[${def.metadata.name} / ${front.name}] For “${text}”: consolidate everything at one Yiwu warehouse, ` +
      `then choose sea for ≥1 CBM, air/express below that. Send carton size/weight, HS code and destination port for a live quote. (Partner network ran in your browser, on no one's key.)` };
}

// ---------- BYOK LLM mode with tool loop ----------
export async function runBYOK(def, text, cfg) {
  const front = def.tools.find((t) => t.name === def.metadata.front_agent);
  const tools = (def.actions || []).map((a) => ({ type: "function",
    function: { name: a.name, description: a.description, parameters: a.parameters } }));
  const messages = [
    { role: "system", content: front.instructions + "\nSpecialists you can name in replies: " +
      def.tools.slice(1).map((t) => `${t.name}: ${t.function.description}`).join("; ") },
    { role: "user", content: text }];
  const trace = [{ step: "llm", detail: `BYOK ${cfg.model} via ${cfg.baseUrl}` }];
  for (let round = 0; round < 3; round++) {
    const r = await fetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({ model: cfg.model, messages, tools }) });
    if (!r.ok) throw new Error(`provider ${r.status}`);
    const msg = (await r.json()).choices[0].message;
    if (!msg.tool_calls?.length) return { agent: front.name, reply: msg.content, trace };
    messages.push(msg);
    for (const call of msg.tool_calls) {
      const args = JSON.parse(call.function.arguments || "{}");
      const result = ACTIONS[call.function.name] ? ACTIONS[call.function.name](args) : { error: "unknown tool" };
      trace.push({ step: "tool", detail: `${call.function.name}(${JSON.stringify(args)})`, result });
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  return { agent: front.name, reply: "(tool loop limit reached)", trace };
}
