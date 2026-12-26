-- Adds the Google login: users, sessions, and an owner for tasks and categories.
--
-- SAFE FOR EXISTING DATA: no row is deleted and no row gets an owner.
-- Existing tasks and categories keep "userId" = NULL. The app shows them to nobody
-- until somebody assigns them by hand (see docs/DATABASE.md).

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "googleSub" VARCHAR(255) NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- AlterTable: the owner starts empty for existing rows.
ALTER TABLE "Task" ADD COLUMN     "userId" UUID;

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "nameKey" VARCHAR(100),
ADD COLUMN     "userId" UUID;

-- Fill "nameKey" for existing categories, and only then make it required.
UPDATE "Category" SET "nameKey" = lower("name");
ALTER TABLE "Category" ALTER COLUMN "nameKey" SET NOT NULL;

-- DropIndex: names are now unique per user, no longer in the whole table.
DROP INDEX "Category_name_key";

-- CreateIndex
CREATE UNIQUE INDEX "User_googleSub_key" ON "User"("googleSub");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Task_userId_createdAt_idx" ON "Task"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Category_userId_nameKey_key" ON "Category"("userId", "nameKey");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
