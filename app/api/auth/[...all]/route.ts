import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "../../../../lib/store";

export const runtime = "nodejs";
export const GET = async (request: Request) => toNextJsHandler(await auth()).GET(request);
export const POST = async (request: Request) => toNextJsHandler(await auth()).POST(request);
