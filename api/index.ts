import app from "../server/index.js";

export default function handler(req: any, res: any) {
  const originalUrl = String(req.url || "/");
  const parsed = new URL(originalUrl, "http://localhost");
  const routedPath = parsed.searchParams.get("__magani_path");
  if (routedPath) {
    parsed.searchParams.delete("__magani_path");
    req.url = `/api/${routedPath.replace(/^\/+/, "")}${parsed.search ? parsed.search : ""}`;
  } else if (parsed.pathname === "/") {
    req.url = `/api/${parsed.search}`;
  }
  return app(req, res);
}
