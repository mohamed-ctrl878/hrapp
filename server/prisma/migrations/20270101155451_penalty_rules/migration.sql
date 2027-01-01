-- CreateEnum
CREATE TYPE "ViolationTrigger" AS ENUM ('LATE', 'EARLY_LEAVE', 'ABSENCE', 'MISSING_CHECK_OUT');

-- CreateEnum
CREATE TYPE "RepeatPeriod" AS ENUM ('MONTH', 'YEAR');

-- AlterTable
ALTER TABLE "Penalty" ADD COLUMN     "minutes" INTEGER,
ADD COLUMN     "occurrence" INTEGER,
ADD COLUMN     "replacesTime" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ruleId" UUID,
ADD COLUMN     "trigger" "ViolationTrigger",
ALTER COLUMN "requestedById" DROP NOT NULL;

-- CreateTable
CREATE TABLE "PenaltyRule" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "trigger" "ViolationTrigger" NOT NULL,
    "minMinutes" INTEGER NOT NULL DEFAULT 1,
    "branchId" UUID,
    "departmentId" UUID,
    "period" "RepeatPeriod" NOT NULL DEFAULT 'MONTH',
    "autoApprove" BOOLEAN NOT NULL DEFAULT false,
    "replacesTime" BOOLEAN NOT NULL,
    "startDate" DATE NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PenaltyRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PenaltyRuleStep" (
    "id" UUID NOT NULL,
    "ruleId" UUID NOT NULL,
    "order" INTEGER NOT NULL,
    "penaltyTypeId" UUID NOT NULL,

    CONSTRAINT "PenaltyRuleStep_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PenaltyRule_name_key" ON "PenaltyRule"("name");

-- CreateIndex
CREATE UNIQUE INDEX "PenaltyRuleStep_ruleId_order_key" ON "PenaltyRuleStep"("ruleId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "Penalty_employeeId_date_trigger_key" ON "Penalty"("employeeId", "date", "trigger");

-- AddForeignKey
ALTER TABLE "PenaltyRule" ADD CONSTRAINT "PenaltyRule_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PenaltyRule" ADD CONSTRAINT "PenaltyRule_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PenaltyRuleStep" ADD CONSTRAINT "PenaltyRuleStep_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "PenaltyRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PenaltyRuleStep" ADD CONSTRAINT "PenaltyRuleStep_penaltyTypeId_fkey" FOREIGN KEY ("penaltyTypeId") REFERENCES "PenaltyType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Penalty" ADD CONSTRAINT "Penalty_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "PenaltyRule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

