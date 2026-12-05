-- CreateTable
CREATE TABLE "_GroupBlockedUsers" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_GroupBlockedUsers_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_GroupBlockedUsers_B_index" ON "_GroupBlockedUsers"("B");

-- AddForeignKey
ALTER TABLE "_GroupBlockedUsers" ADD CONSTRAINT "_GroupBlockedUsers_A_fkey" FOREIGN KEY ("A") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_GroupBlockedUsers" ADD CONSTRAINT "_GroupBlockedUsers_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill existing single-group bans into the per-(groupId, userId) join table
INSERT INTO "_GroupBlockedUsers" ("A", "B")
SELECT "groupId", "id"
FROM "User"
WHERE "groupId" IS NOT NULL
ON CONFLICT DO NOTHING;

-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_groupId_fkey";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "groupId";
