import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db, credentials } from "~/db/client";
import { getAuth } from "~/lib/auth-helpers";
import { generateWorkspaceName } from "~/lib/generateWorkspaceName";

export const runtime = "nodejs";

const generateNameSchema = z.object({
  prompt: z.string().min(1).max(10000),
  baseBranch: z.string().optional(),
});

export async function POST(request: NextRequest) {
  const authResult = await getAuth();
  if (!authResult.success) {
    return authResult.error;
  }
  const { user } = authResult.auth;

  const body = await request.json();
  const parsed = generateNameSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const { prompt, baseBranch } = parsed.data;

  // If working on a non-main/master branch, use the branch name directly
  if (baseBranch && baseBranch !== "main" && baseBranch !== "master") {
    const name = `${baseBranch}-${Date.now().toString(36)}${Math.random().toString(36).substring(2, 5)}`;
    return NextResponse.json({ name, generated: false });
  }

  // Otherwise, use AI to generate a smart name based on the prompt
  const credential = await db.query.credentials.findFirst({
    where: and(
      eq(credentials.userId, user.id),
      eq(credentials.type, "anthropic_api_key"),
    ),
  });

  const result = await generateWorkspaceName({
    prompt,
    anthropicApiKey: credential?.encryptedValue,
    baseBranch,
  });

  return NextResponse.json(result);
}
