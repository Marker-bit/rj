import Image from "next/image";
import { notFound } from "next/navigation";
import AnswerQuestion from "@/app/(app)/support/answer-question";
import { db } from "@/lib/db";
import { isAllowedImageUrl } from "@/lib/image-url";
import { validateRequest } from "@/lib/server-validate-request";
import { publicUserSelect } from "@/lib/user-select";
import QuestionButtons from "./question-buttons";
import ReadButton from "./read-button";

export default async function Page(props: {
  params: Promise<{ questionId: string }>;
}) {
  const params = await props.params;
  const { user } = await validateRequest();
  if (!user || !user.admin) return null;
  const question = await db.supportQuestion.findUnique({
    where: { id: params.questionId },
    include: {
      answers: {
        include: {
          fromUser: { select: publicUserSelect },
          read: true,
        },
      },
      fromUser: { select: publicUserSelect },
    },
  });
  if (!question) return notFound();
  return (
    <div className="m-2 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        {question.fromUser.avatarUrl &&
          isAllowedImageUrl(question.fromUser.avatarUrl) && (
            <Image
              src={question.fromUser.avatarUrl}
              alt={"avatar"}
              width={48}
              height={48}
              className="size-10 rounded-full"
            />
          )}
        <div className="flex flex-col">
          <div>
            {question.fromUser.firstName} {question.fromUser.lastName}
          </div>
          <div className="text-muted-foreground">
            @{question.fromUser.username}
          </div>
        </div>
      </div>
      <h1 className="text-3xl font-bold">{question.title}</h1>
      <div>{question.content}</div>
      <QuestionButtons
        question={{ id: question.id, isDone: question.isDone }}
      />

      <div>
        {question.answers.map((answer) => (
          <div key={answer.id} className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              {answer.fromUser.avatarUrl &&
                isAllowedImageUrl(answer.fromUser.avatarUrl) && (
                  <Image
                    src={answer.fromUser.avatarUrl}
                    alt={"avatar"}
                    width={48}
                    height={48}
                    className="size-10 rounded-full"
                  />
                )}
              <div className="flex flex-col">
                <div>
                  {answer.fromUser.firstName} {answer.fromUser.lastName}
                </div>
                <div className="text-muted-foreground">
                  @{answer.fromUser.username}
                </div>
              </div>
            </div>
            <div>{answer.content}</div>
            <ReadButton
              answerId={answer.id}
              read={!!answer.read.find((r) => r.userId === user.id)}
            />
          </div>
        ))}
        <AnswerQuestion questionId={question.id} />
      </div>
    </div>
  );
}
