import app from "../../server/index.js";

// Vercel can invoke nested API functions with a function-local URL.
// Normalize it to the Express route before handing off the request.
export default function handler(req: any, res: any) {
  req.url = "/api/catalog/medicine-options";
  return app(req, res);
}
