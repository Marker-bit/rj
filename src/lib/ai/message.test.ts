import { convertToModelMessages, modelMessageSchema } from "ai";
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
    const modelMessages = convertToModelMessages(sanitized, {
      ignoreIncompleteToolCalls: true,
    });
    for (const modelMessage of modelMessages) {
      expect(modelMessageSchema.safeParse(modelMessage).success).toBe(true);
    }
  });

  it("drops malformed approval objects and validates sanitized approval turns against modelMessageSchema", () => {
    const messages = [
      {
        id: "m1",
        role: "user",
        parts: [{ type: "text", text: "Delete my book" }],
      },
      {
        id: "m2",
        role: "assistant",
        parts: [
          // Malformed approval objects that would fail AI SDK schema validation
          {
            type: "tool-deleteBook",
            toolCallId: "bad-missing-id",
            state: "approval-responded",
            input: { id: "b1" },
            approval: { approved: false },
          },
          {
            type: "tool-deleteBook",
            toolCallId: "bad-id-type",
            state: "approval-responded",
            input: { id: "b1" },
            approval: { id: 123, approved: false },
          },
          {
            type: "tool-deleteBook",
            toolCallId: "bad-approved-type",
            state: "approval-responded",
            input: { id: "b1" },
            approval: { id: "a1", approved: "no" },
          },
          {
            type: "tool-deleteBook",
            toolCallId: "bad-missing-approved",
            state: "approval-responded",
            input: { id: "b1" },
            approval: { id: "a2" },
          },
          {
            type: "tool-deleteBook",
            toolCallId: "bad-reason-type",
            state: "output-denied",
            input: { id: "b1" },
            approval: { id: "a3", approved: false, reason: 42 },
          },
          {
            type: "tool-deleteBook",
            toolCallId: "bad-denied-approved-true",
            state: "output-denied",
            input: { id: "b1" },
            approval: { id: "a4", approved: true },
          },
          {
            type: "tool-deleteBook",
            toolCallId: "bad-requested-id",
            state: "approval-requested",
            input: { id: "b1" },
            approval: { id: 999 },
          },
          {
            type: "tool-getAllBooks",
            toolCallId: "bad-output-available-approval",
            state: "output-available",
            input: {},
            output: [],
            approval: { id: null },
          },
          // Valid approval turns that must survive sanitization and satisfy modelMessageSchema
          {
            type: "tool-deleteBook",
            toolCallId: "valid-denied",
            state: "approval-responded",
            input: { id: "b1" },
            approval: { id: "ap-1", approved: false, reason: "User cancelled" },
          },
          {
            type: "tool-deleteBook",
            toolCallId: "valid-approved",
            state: "approval-responded",
            input: { id: "b2" },
            approval: { id: "ap-2", approved: true },
          },
          {
            type: "tool-deleteBook",
            toolCallId: "valid-requested",
            state: "approval-requested",
            input: { id: "b3" },
            approval: { id: "ap-3" },
          },
        ],
      },
    ] as unknown as MyUIMessage[];

    const sanitized = sanitizeMessagesForProvider(messages);
    expect(sanitized).toHaveLength(2);
    expect(sanitized[1]?.parts).toEqual([
      {
        type: "tool-deleteBook",
        toolCallId: "valid-denied",
        state: "output-denied",
        input: { id: "b1" },
        approval: { id: "ap-1", approved: false, reason: "User cancelled" },
      },
      {
        type: "tool-deleteBook",
        toolCallId: "valid-approved",
        state: "approval-responded",
        input: { id: "b2" },
        approval: { id: "ap-2", approved: true },
      },
      {
        type: "tool-deleteBook",
        toolCallId: "valid-requested",
        state: "approval-requested",
        input: { id: "b3" },
        approval: { id: "ap-3" },
      },
    ]);

    const modelMessages = convertToModelMessages(sanitized, {
      ignoreIncompleteToolCalls: true,
    });
    expect(modelMessages.length).toBeGreaterThan(0);
    for (const modelMessage of modelMessages) {
      expect(modelMessageSchema.safeParse(modelMessage).success).toBe(true);
    }
  });
});
