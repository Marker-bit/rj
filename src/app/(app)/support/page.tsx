import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/require-user";
import { publicUserSelect } from "@/lib/user-select";
import AskQuestion from "./ask-question";
import SupportQuestionCard from "./support-question";

export default async function Page() {
  const user = await requireUser();

  const questions = await db.supportQuestion.findMany({
    where: {
      fromUserId: user.id,
    },
    include: {
      answers: {
        include: {
          fromUser: { select: publicUserSelect },
          read: true,
        },
      },
    },
  });

  return (
    <div className="m-2 flex flex-col items-start gap-2 max-sm:mb-[15vh]">
      <h1 className="text-3xl font-bold">Поддержка</h1>
      <p className="text-sm text-muted-foreground">
        Ответы на популярные вопросы — в разделе{" "}
        <Link
          href="/faq"
          className="underline underline-offset-4 hover:text-primary"
        >
          «Частые вопросы»
        </Link>
        .
      </p>
      <AskQuestion />
      {questions.map((question) => (
        <SupportQuestionCard
          currentUser={user}
          key={question.id}
          question={question}
        />
      ))}
    </div>
  );
}
