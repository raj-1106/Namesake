import { ACTION_HEADERS } from "../lib/actions";

const RULES = {
  rules: [
    { pathPattern: "/mint/*", apiPath: "/api/actions/mint/*" },
    { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
  ],
};

export function GET() {
  return Response.json(RULES, { headers: ACTION_HEADERS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}
