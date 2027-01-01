# ProfitNod MCP

Ask Claude, Cursor or any MCP client what your Shopify store really made after product costs, shipping, payment fees and ad spend.

![Three real questions answered from the live server, on a demo store](docs/demo.gif)

[ProfitNod](https://profitnod.com/go/mcp?s=github-readme) is a Shopify app with a hosted MCP server. This repository is a small bridge to it, with no dependencies, for apps that start a local program instead of connecting to a web address. The app itself is not open source.

## Set up

1. [Install ProfitNod](https://profitnod.com/go/mcp?s=github-readme) on your store. There is a free plan.
2. In the app open **Connect AI** and copy your connection key (it starts with `pn_`). The whole link works too. Treat it like a password.
3. Add the server to your AI app.

**Claude Desktop** (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "profitnod": {
      "command": "npx",
      "args": ["-y", "github:harelos/profitnod-mcp"],
      "env": { "PROFITNOD_KEY": "pn_your_key" }
    }
  }
}
```

**Cursor** (`~/.cursor/mcp.json`) takes the same block.

**Claude Code** can connect to the web address directly, without this bridge:

```bash
claude mcp add --transport http profitnod https://profitnod.com/mcp --header "Authorization: Bearer pn_your_key"
```

Apps that accept a remote MCP address (with sign-in) can use `https://profitnod.com/mcp`.

## Things to ask

- Did my ads make money in the last 30 days?
- What is my break-even ROAS, and how is it calculated?
- Which products have the thinnest margin?
- Which products are missing a cost?
- Can I trust these numbers?

## What it can do

26 tools and 7 ready prompts. A connection is read-only unless you choose more in the app.

| | Tools |
|---|---|
| Profit | `get_profit_summary`, `get_daily_profit`, `get_product_profit`, `explain_break_even` |
| Ads | `get_campaign_decisions`, `list_ad_spend` (spend is entered by you or your AI; there is no ad account sync) |
| Checks | `get_profit_audit`, `check_data_trust`, `list_missing_costs`, `get_setup_status` |
| Paid plans | `get_profit_autopsy`, `scan_margin_leaks`, recording spend and costs, proposing store changes |

Proposed store changes do nothing until you approve them inside the app. Nothing here changes your ads.

Without a key the server still starts and lists its tools, so you can look before you install.

## Privacy

The bridge sends your requests and your key to `profitnod.com` only, and stores nothing on your computer. See the [privacy policy](https://profitnod.com/privacy).

## Development

```bash
node --test                              # offline tests
PROFITNOD_KEY=pn_... node scripts/live.mjs  # against the live server
```

MIT
