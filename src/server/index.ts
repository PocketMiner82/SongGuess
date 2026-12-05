import { routePartykitRequest } from "partyserver";


export { SongGuessAPI } from "./api/SongGuessAPI";

export { SongGuessServer } from "./SongGuessServer";

export default {
  async fetch(req, env) {
    const url: URL = new URL(req.url);

    // route api endpoint to a shared durable object
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/parties/api/")) {
      const stub = env.SongGuessAPI.getByName("default");
      return stub.fetch(req);
    }

    return await routePartykitRequest(req, { ...env })
      || new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
