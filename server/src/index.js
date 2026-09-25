import { createApp } from "./app.js";

const PORT = Number(process.env.PORT) || 8080;
createApp().listen(PORT, "0.0.0.0", () => {
  console.log(`medicine inventory listening on http://0.0.0.0:${PORT}`);
});
