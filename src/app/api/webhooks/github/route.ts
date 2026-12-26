import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { verifyGitHubWebhookSignature } from "@/lib/crypto";
import { processGitHubWebhookEvent } from "@/lib/github/webhooks";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");
  const deliveryId = request.headers.get("x-github-delivery") || `local-${Date.now()}`;
  const eventName = request.headers.get("x-github-event") || "unknown";

  const secret = getEnv().GITHUB_WEBHOOK_SECRET;
  const signatureValid = verifyGitHubWebhookSignature(rawBody, signature, secret);

  if (secret && !signatureValid) {
    return NextResponse.json(
      { error: "Invalid webhook signature" },
      { status: 401 }
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  try {
    const result = await processGitHubWebhookEvent({
      deliveryId,
      eventName,
      signatureValid: secret ? signatureValid : true,
      payload,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("Webhook processing failed:", err);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
