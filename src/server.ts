import { defineServer } from "@kaneo/plugin-sdk/server";
import { registerAgileEvents } from "./server/events.js";
import { registerAgileRoutes } from "./server/routes.js";
import { agileSettings } from "./server/settings.js";

export default defineServer({
  settings: agileSettings,
  setup(kaneo) {
    registerAgileRoutes(kaneo);
    registerAgileEvents(kaneo);
  },
});
