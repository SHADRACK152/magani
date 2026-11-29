// Explicit Vercel function route for the nested Patient Continuity availability endpoint.
// Vite projects do not get Next.js-style catch-all API routing, so this path
// must exist as a concrete function entrypoint.
export { default } from "../../../server/index.js";
