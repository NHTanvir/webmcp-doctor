// The same page against the current spec (2026-11-24) and Chrome's guidance.
if ("modelContext" in document) {
  const controller = new AbortController();
  await document.modelContext.registerTool(
    {
      name: "search_orders",
      description: "Searches the signed-in user's orders by product name or order number.",
      inputSchema: { type: "object", properties: { query: { type: "string", description: "Product name or order number" } }, required: ["query"] },
      annotations: { readOnlyHint: true },
      execute: async ({ query }, { signal }) => ({ orders: await findOrders(query, signal) }),
    },
    { signal: controller.signal },
  );
  await document.modelContext.registerTool({
    name: "cancel_order",
    description: "Cancels one order that has not shipped yet. Use it when the user asks to cancel a specific order.",
    inputSchema: { type: "object", properties: { orderId: { type: "string", description: "The order number" } }, required: ["orderId"] },
    annotations: { consequentialHint: true },
    execute: async ({ orderId }) => cancelOrder(orderId),
  });
}
