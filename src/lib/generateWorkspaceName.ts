import Anthropic from "@anthropic-ai/sdk";

import { createLogger } from "./logger";

const logger = createLogger("generate-workspace-name");

export interface GenerateNameResult {
  name: string;
  generated: boolean;
}

export interface NameGenerationOptions {
  prompt: string;
  anthropicApiKey?: string;
  baseBranch?: string;
}

/**
 * Generate a workspace name from a prompt using Claude Haiku.
 * Falls back to a simple name generation if no API key is provided or if the AI call fails.
 */
export async function generateWorkspaceName(
  prompt: string,
  anthropicApiKey?: string,
): Promise<GenerateNameResult>;
export async function generateWorkspaceName(
  options: NameGenerationOptions,
): Promise<GenerateNameResult>;
export async function generateWorkspaceName(
  promptOrOptions: string | NameGenerationOptions,
  anthropicApiKey?: string,
): Promise<GenerateNameResult> {
  // Support both old signature and new options object
  const options: NameGenerationOptions =
    typeof promptOrOptions === "string"
      ? { prompt: promptOrOptions, anthropicApiKey }
      : promptOrOptions;

  const { prompt, anthropicApiKey: apiKey, baseBranch } = options;
  if (!apiKey) {
    const fallbackName = generateFallbackName(prompt);
    return { name: fallbackName, generated: false };
  }

  try {
    const anthropic = new Anthropic({
      apiKey: apiKey,
    });

    // Build context for AI prompt - include branch name if not main/master
    let contextInfo = "";
    if (baseBranch && baseBranch !== "main" && baseBranch !== "master") {
      contextInfo += `\n<branch>${baseBranch}</branch>`;
    }

    const message = await anthropic.messages.create({
      model: "claude-haiku-4-5",
      max_tokens: 50,
      messages: [
        {
          role: "user",
          content: `Generate a short, concise workspace name (2-4 words) for the following task. The name should be lowercase, use hyphens between words, and describe the main purpose of the task.${contextInfo ? " Take into account the branch name to provide additional context about what work is being done." : ""} Return ONLY the name, nothing else.
<task>
${prompt.replace(/</g, "&lt;").replace(/>/g, "&gt;")}
</task>${contextInfo}`,
        },
      ],
    });

    // Extract the text content from the response
    const textContent = message.content.find((block) => block.type === "text");
    if (!textContent || textContent.type !== "text") {
      const fallbackName = generateFallbackName(prompt);
      return { name: fallbackName, generated: false };
    }

    // Clean up the generated name
    let generatedName = textContent.text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .substring(0, 30);

    // Handle edge case where cleaned name is empty
    if (!generatedName) {
      generatedName = "workspace";
    }

    // Add timestamp + random suffix to ensure uniqueness
    generatedName = `${generatedName}-${Date.now().toString(36)}${Math.random().toString(36).substring(2, 5)}`;

    logger.info(
      { prompt: prompt.substring(0, 100), generatedName },
      "Generated workspace name",
    );

    return { name: generatedName, generated: true };
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : "Unknown error" },
      "Failed to generate workspace name with AI",
    );
    // Fall back to simple name generation
    const fallbackName = generateFallbackName(prompt);
    return { name: fallbackName, generated: false };
  }
}

/**
 * Generate a simple fallback name from the prompt without using AI.
 */
export function generateFallbackName(prompt: string): string {
  return (
    (prompt
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .split(/\s+/)
      .slice(0, 4)
      .join("-")
      .substring(0, 30) || "workspace") +
    `-${Date.now().toString(36)}${Math.random().toString(36).substring(2, 5)}`
  );
}
