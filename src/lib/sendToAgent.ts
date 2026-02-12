import { createLogger } from "./logger";

const logger = createLogger("send-to-agent");

export interface SendToAgentOptions {
  opencodeServerUrl: string;
  sessionId: string;
  message: string;
  // Optional context for better logging
  workspaceId?: string;
  workspaceName?: string;
  prNumber?: number;
}

/**
 * Send a message to the OpenCode agent in an active session.
 * Used for feeding back CI errors, PR comments, etc.
 */
export async function sendToAgent({
  opencodeServerUrl,
  sessionId,
  message,
  workspaceId,
  workspaceName,
  prNumber,
}: SendToAgentOptions): Promise<boolean> {
  try {
    logger.info(
      {
        sessionId,
        messageLength: message.length,
        workspaceId,
        workspaceName,
        prNumber,
      },
      "Sending message to agent",
    );

    const response = await fetch(
      `${opencodeServerUrl}/session/${sessionId}/prompt_async`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parts: [{ type: "text", text: message }],
        }),
      },
    );

    if (response.ok || response.status === 204) {
      logger.info(
        {
          sessionId,
          workspaceId,
          workspaceName,
          prNumber,
        },
        "Message sent to agent successfully",
      );
      return true;
    } else {
      logger.error(
        {
          sessionId,
          status: response.status,
          statusText: response.statusText,
          workspaceId,
          workspaceName,
          prNumber,
        },
        "Failed to send message to agent",
      );
      return false;
    }
  } catch (error) {
    logger.error(
      {
        sessionId,
        error: error instanceof Error ? error.message : "Unknown error",
        workspaceId,
        workspaceName,
        prNumber,
      },
      "Error sending message to agent",
    );
    return false;
  }
}
