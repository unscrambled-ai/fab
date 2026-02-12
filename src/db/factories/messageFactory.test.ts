/**
 * @vitest-environment node
 */

import { eq } from "drizzle-orm";

import { db, messages, User, Repo, Session } from "~/db/client";

import { messageFactory } from "./messageFactory";
import { repoFactory } from "./repoFactory";
import { sessionFactory } from "./sessionFactory";
import { userFactory } from "./userFactory";

describe("messageFactory", () => {
  let user: User;
  let repo: Repo;
  let session: Session;

  beforeEach(async () => {
    user = await userFactory.create();
    repo = await repoFactory.create({ userId: user.id });
    session = await sessionFactory.create({ userId: user.id, repoId: repo.id });
  });

  test("should create a message record with defaults", async () => {
    const message = await messageFactory.create({ sessionId: session.id });

    expect(message.id).toBeDefined();
    expect(message.createdAt).toBeDefined();
    expect(message.sessionId).toBe(session.id);
    expect(message.role).toBe("user");
    expect(message.content).toBeDefined();
  });

  test("should create a message record with custom values", async () => {
    const message = await messageFactory.create({
      sessionId: session.id,
      role: "assistant",
      content: "I'll help you fix that bug.",
      tokensUsed: 150,
    });

    expect(message.role).toBe("assistant");
    expect(message.content).toBe("I'll help you fix that bug.");
    expect(message.tokensUsed).toBe(150);
  });

  test("should create a tool message", async () => {
    const message = await messageFactory.create({
      sessionId: session.id,
      role: "tool",
      content: "File contents read successfully",
      toolName: "read_file",
      toolResult: { success: true, path: "/src/index.ts" },
    });

    expect(message.role).toBe("tool");
    expect(message.toolName).toBe("read_file");
    expect(message.toolResult).toEqual({
      success: true,
      path: "/src/index.ts",
    });
  });

  test("should create multiple message records", async () => {
    const messageList = [];
    for (let i = 0; i < 3; i++) {
      const message = await messageFactory.create({ sessionId: session.id });
      messageList.push(message);
    }

    expect(messageList.length).toBe(3);

    // Verify each message exists and has unique IDs
    const ids = messageList.map((m) => m.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(3);
  });

  test("should verify record exists in database", async () => {
    const message = await messageFactory.create({ sessionId: session.id });

    const result = await db
      .select()
      .from(messages)
      .where(eq(messages.id, message.id));

    expect(result.length).toBe(1);
    expect(result[0].id).toBe(message.id);
    expect(result[0].sessionId).toBe(session.id);
  });
});
