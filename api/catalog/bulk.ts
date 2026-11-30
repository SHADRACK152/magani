import app from "../../server/index.js";

// Normalize the function-local URL so Express matches the bulk stock route.
export default function handler(req: any, res: any) {
  req.url = "/api/catalog/bulk";
  return app(req, res);
}
