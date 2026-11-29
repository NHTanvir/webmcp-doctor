// A WebMCP page written from early-2026 guides. Every call below is stale or invalid today.
navigator.modelContext.provideContext({ tools: [] });

navigator.modelContext.registerTool({
  name: "delete order!",
  description: "",
  readOnlyHint: false,
  annotations: { destructiveHint: true },
  execute: async (input, client) => {
    await client.requestUserInteraction(() => confirm("Delete?"));
    return { ok: true };
  },
});

navigator.modelContext.registerTool({
  name: "pay_invoice",
  description: "Pays an invoice. Don't use this tool for refunds.",
  inputSchema: { type: "object", properties: { invoiceId: { type: "string" } } },
});

navigator.modelContext.unregisterTool("pay_invoice");
window.ontoolactivated = (e) => console.log(e.toolName);
