# Yiwu Sourcing Desk — Open Agentic Website (skeleton)

Entry skeleton for the Open Agentic Web Challenge (Cognizant/Devpost).
- `agent-manifest.json` — site manifest indexing the agent network
- `yiwu_sourcing.network.json` — data-only agent network definition (front agent `sourcing_guide` + 3 specialists)
- `runtime/runtime.js` — browser runtime: loads/validates the network, runs it locally, optional BYOK OpenAI-compatible provider
- `index.html` — interaction interface + optional LLM/key configuration

Serve statically (GitHub Pages). No server, no keys stored.
