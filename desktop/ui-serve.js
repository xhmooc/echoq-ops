const { app } = require("electron");
const { ensureDirs, WEB_STATIC_DIR } = require("./dist/core/config");
const { startServer } = require("./dist/server/http");
const { buildRouter } = require("./dist/server/routes");

app.whenReady().then(() => {
  ensureDirs();
  const server = startServer({
    router: buildRouter(),
    webDir: WEB_STATIC_DIR,
    port: 8799,
    host: "127.0.0.1",
  });
  server.on("listening", () => console.log("UI server ready: http://127.0.0.1:8799"));
});
app.on("window-all-closed", () => {});
