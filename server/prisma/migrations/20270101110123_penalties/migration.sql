-- CreateEnum
CREATE TYPE "PenaltyMethod" AS ENUM ('WARNING', 'DAYS', 'FIXED');

-- CreateTable
CREATE TABLE "PenaltyType" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT,
    "method" "PenaltyMethod" NOT NULL,
    "value" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PenaltyType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Penalty" (
    "id" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "penaltyTypeId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "method" "PenaltyMethod" NOT NULL,
    "value" DECIMAL(10,2) NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" UUID NOT NULL,
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "attachmentName" TEXT,
    "attachmentStored" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Penalty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Advance" (
    "id" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "installments" INTEGER NOT NULL,
    "startMonth" DATE NOT NULL,
    "reason" TEXT,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" UUID NOT NULL,
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Advance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdvanceInstallment" (
    "id" UUID NOT NULL,
    "advanceId" UUID NOT NULL,
    "month" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paidAt" TIMESTAMP(3),

    CONSTRAINT "AdvanceInstallment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PenaltyType_name_key" ON "PenaltyType"("name");

-- CreateIndex
CREATE INDEX "Penalty_employeeId_date_idx" ON "Penalty"("employeeId", "date");

-- CreateIndex
CREATE INDEX "Penalty_status_idx" ON "Penalty"("status");

-- CreateIndex
CREATE INDEX "Advance_employeeId_idx" ON "Advance"("employeeId");

-- CreateIndex
CREATE INDEX "AdvanceInstallment_month_paidAt_idx" ON "AdvanceInstallment"("month", "paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "AdvanceInstallment_advanceId_month_key" ON "AdvanceInstallment"("advanceId", "month");

-- AddForeignKey
ALTER TABLE "Penalty" ADD CONSTRAINT "Penalty_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Penalty" ADD CONSTRAINT "Penalty_penaltyTypeId_fkey" FOREIGN KEY ("penaltyTypeId") REFERENCES "PenaltyType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Advance" ADD CONSTRAINT "Advance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvanceInstallment" ADD CONSTRAINT "AdvanceInstallment_advanceId_fkey" FOREIGN KEY ("advanceId") REFERENCES "Advance"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Starting catalogue. HR can change or remove it.
INSERT INTO "PenaltyType" ("id", "name", "nameEn", "method", "value") VALUES
  (gen_random_uuid(), 'إنذار', 'Warning', 'WARNING', 0),
  (gen_random_uuid(), 'خصم نصف يوم', 'Half-day deduction', 'DAYS', 0.5),
  (gen_random_uuid(), 'خصم يوم', 'One-day deduction', 'DAYS', 1);
