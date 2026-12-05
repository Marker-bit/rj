-- CreateTable
CREATE TABLE IF NOT EXISTS "_GroupBlockedUsers" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_GroupBlockedUsers_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "_GroupBlockedUsers_B_index" ON "_GroupBlockedUsers"("B");

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "_GroupBlockedUsers" ADD CONSTRAINT "_GroupBlockedUsers_A_fkey" FOREIGN KEY ("A") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "_GroupBlockedUsers" ADD CONSTRAINT "_GroupBlockedUsers_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Backfill existing single-group bans into the per-(groupId, userId) join table
DO $$ BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'User'
          AND column_name = 'groupId'
    ) THEN
        INSERT INTO "_GroupBlockedUsers" ("A", "B")
        SELECT "groupId", "id"
        FROM "User"
        WHERE "groupId" IS NOT NULL
        ON CONFLICT DO NOTHING;
    END IF;
END $$;

-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_groupId_fkey";

-- AlterTable
ALTER TABLE "User" DROP COLUMN IF EXISTS "groupId";
