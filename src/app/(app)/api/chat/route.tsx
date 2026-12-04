import { openrouter } from "@openrouter/ai-sdk-provider";
import { convertToModelMessages, streamText } from "ai";
import type { NextRequest } from "next/server";
import { toolSetForUser } from "@/lib/ai/tools/toolset";
import type { MyUIMessage } from "@/lib/ai/message";
import { sanitizeMessagesForProvider } from "@/lib/ai/message";
import { db } from "@/lib/db";
import { normalizeDefaultFields } from "@/lib/default-fields";
import { checkRateLimit } from "@/lib/rate-limit";
import { validateRequest } from "@/lib/server-validate-request";

// Allow streaming responses up to 30 seconds
export const maxDuration = 30;

const CHAT_MODEL = "deepseek/deepseek-v4.1-flash-1017";
const CHAT_PROVIDER = {
  order: ["particle-ai/us/flex"],
  allow_fallbacks: false,
};

export async function POST(req: NextRequest) {
  const { user } = await validateRequest();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { aiEnabled } = await db.user.findUniqueOrThrow({
    where: {
      id: user.id,
    },
    select: {
      aiEnabled: true,
    },
  });
  if (!aiEnabled) {
    return new Response("Unauthorized", { status: 401 });
  }

  const rateLimit = checkRateLimit(`chat:${user.id}`, {
    limit: 30,
    windowMs: 60 * 1000,
  });
  if (!rateLimit.ok) {
    return new Response("Too Many Requests", { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response("Bad Request", { status: 400 });
  }
  const bodyRecord =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};

  const messages = Array.isArray(bodyRecord.messages)
    ? (bodyRecord.messages
        .filter((message) => {
          if (typeof message !== "object" || message === null) {
            return false;
          }

          const role = (message as { role?: unknown }).role;
          return (
            (role === "user" || role === "assistant") &&
            Array.isArray((message as { parts?: unknown }).parts)
          );
        })
        .slice(-100) as MyUIMessage[])
    : [];
  const allowedTools = Array.isArray(bodyRecord.allowedTools)
    ? bodyRecord.allowedTools.filter(
        (tool): tool is string => typeof tool === "string",
      )
    : [];
  const defaultFields = normalizeDefaultFields(bodyRecord.defaultFields);

  const toolSet = Object.fromEntries(
    Object.entries(toolSetForUser(user)).filter(([key, _value]) =>
      allowedTools.includes(key),
    ),
  );

  const askUserEnabled = "askUser" in toolSet;

  const result = streamText({
    model: openrouter(CHAT_MODEL as any, { provider: CHAT_PROVIDER }),
    system: `Ты - помощник пользователя в онлайн-сайте Читательский Дневник. Ты должен отвечать только на запросы по теме книг: создание, удаление, т.д. Также ты можешь общаться с пользователем на темы, близкие к книгам, и рекомендовать ему их. Никогда не сообщай пользователю идентфикаторы. Если запуск функции требует получения идентификатора объекта, нельзя спрашивать об этом у пользователя, а нужно получить список всех объектов и извлечь оттуда идентификатор. Не используй много заголовков. Если пользователь отклонил выполнение инструмента, не пытайся выполнить тот же инструмент снова без явной просьбы: кратко подтверди отмену и предложи безопасную альтернативу. Если ты запустил функцию (tool), не забывай, что если пользователь просил о списке, то нужно написать о нём в текстовом виде. Сегодня - ${new Date().toLocaleDateString("ru-RU")}. Никогда не отправляй ссылки на изображения в чат. Поля, которые пользователь выбрал в настройках для книг: ${defaultFields.length > 0 ? defaultFields.join(", ") : "не задано"}. При создании книги всегда добавляй эти поля, заполняя значения, которые знаешь; неизвестные значения оставляй пустыми и не придумывай их.${askUserEnabled ? " Если нужно, чтобы пользователь выбрал из нескольких вариантов (например, обложку или издание), используй инструмент askUser и передай варианты в options; обложки передавай в coverUrl (только books.google.com). После вызова askUser не повторяй вопрос текстом - он уже показан интерфейсом." : ""}`,
    messages: convertToModelMessages(sanitizeMessagesForProvider(messages), {
      ignoreIncompleteToolCalls: true,
    }),
    tools: toolSet,
  });

  return result.toUIMessageStreamResponse();
}
