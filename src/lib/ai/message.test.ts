import { convertToModelMessages } from "ai";
import { describe, expect, it } from "vitest";
import { type MyUIMessage, sanitizeMessagesForProvider } from "./message";

describe("sanitizeMessagesForProvider", () => {
  it("preserves step-start boundaries so multi-step tool turns stay ordered", () => {
    const messages = [
      {
        id: "m1",
        role: "user",
        parts: [{ type: "text", text: "List my books" }],
      },
      {
        id: "m2",
        role: "assistant",
        parts: [
          { type: "step-start" },
          {
            type: "tool-getAllBooks",
            toolCallId: "tc1",
            state: "output-available",
            input: {},
            output: [{ id: "b1", title: "Dune" }],
          },
          { type: "step-start" },
          { type: "text", text: "You have Dune." },
        ],
      },
    ] as unknown as MyUIMessage[];

    const sanitized = sanitizeMessagesForProvider(messages);
    const modelMessages = convertToModelMessages(sanitized, {
      ignoreIncompleteToolCalls: true,
    });

    expect(modelMessages.map((m) => m.role)).toEqual([
      "user",
      "assistant",
      "tool",
      "assistant",
    ]);
    expect(modelMessages[3]?.content).toEqual([
      { type: "text", text: "You have Dune." },
    ]);
  });

  it("strips file parts and ignores malformed/null/non-string-type/missing-approval parts without throwing", () => {
    const messages = [
      {
        id: "m1",
        role: "user",
        parts: [
          null,
          "bad-part",
          {},
          { type: 123 },
          {
            type: "file",
            mediaType: "image/png",
            url: "http://169.254.169.254/latest/meta-data/",
          },
          { type: "text", text: "Hello" },
        ],
      },
      {
        id: "m2",
        role: "assistant",
        parts: [
          {
            type: "tool-deleteBook",
            toolCallId: "tc2",
            state: "approval-responded",
            input: { id: "b1" },
          },
          {
            type: "tool-deleteBook",
            toolCallId: "tc3",
            state: "output-denied",
            input: { id: "b1" },
          },
        ],
      },
    ] as unknown as MyUIMessage[];

    const sanitized = sanitizeMessagesForProvider(messages);
    expect(sanitized).toHaveLength(1);
    expect(sanitized[0]?.parts).toEqual([{ type: "text", text: "Hello" }]);
    expect(() =>
      convertToModelMessages(sanitized, { ignoreIncompleteToolCalls: true }),
    ).not.toThrow();
  });
});
