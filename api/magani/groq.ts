// Explicit Vercel function route for the protected SMS/field-note parser.
// Nested API paths are given concrete entrypoints to avoid SPA HTML fallbacks.
export { default } from "../../server/index.js";
