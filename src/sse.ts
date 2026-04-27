import type { FastifyReply } from "fastify";

const encoder = new TextEncoder();

export function initSse(reply: FastifyReply): void {
  reply.hijack();
  reply.raw.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
}

export function sseEvent(reply: FastifyReply, event: string, payload: unknown): void {
  const data =
    typeof payload === "string" ? payload : JSON.stringify(payload);
  reply.raw.write(encoder.encode(`event: ${event}\ndata: ${data}\n\n`));
}

export function sseEnd(reply: FastifyReply): void {
  reply.raw.end();
}
