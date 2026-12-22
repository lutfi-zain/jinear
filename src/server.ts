import { defineServer } from "@kaneo/plugin-sdk/server";
import { registerAgileEvents } from "./server/events.js";
import {
  registerAgileMcpTools,
  type McpCapableServerContext,
} from "./server/mcp-tools.js";
import { registerAgileRoutes } from "./server/routes.js";
import { agileSettings } from "./server/settings.js";

export default defineServer({
  settings: agileSettings,
  setup(kaneo) {
    const mcpStatus = registerAgileMcpTools(kaneo as McpCapableServerContext);
    registerAgileRoutes(kaneo, mcpStatus);
    registerAgileEvents(kaneo);
  },
});
