// Route every nested /api/* request to the shared Express application.
// api/index.ts continues to handle the bare /api path.
export { default } from "../server/index.js";
