# Yiwu Sourcing Desk — Open Agentic Website

Entry for the Open Agentic Web Challenge (Cognizant/Devpost).
Live: https://sen607836-cpu.github.io/open-agentic-web/

- `agent-manifest.json` — site manifest indexing the agent network
- `yiwu_sourcing.network.json` — data-only agent network (front agent
  `sourcing_guide` + `product_finder`, `quality_checker`, `logistics_planner`,
  plus four `website_*` tool actions)
- `runtime/runtime.js` — browser runtime: loads/validates the network,
  routes to specialists, executes tool actions, calls peer networks by URL,
  optional BYOK OpenAI-compatible provider with tool loop
- `index.html` — interaction interface, live runtime trace, sourcing brief
  builder, cross-site call demo, optional LLM/key configuration
- `bridge.html` — postMessage bridge so other agent sites can call this one
- `partner/logistics_partner.network.json` — demo partner network

Serve statically (GitHub Pages). No server, no build step, no keys stored.
Without a key the built-in responder runs everything for free.
