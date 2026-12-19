import { defineConfig } from "@kaneo/config";
import agile from "kaneo-plugin-agile";

export default defineConfig({
  official: {
    gantt: false,
  },
  plugins: [agile()],
});
