-- CreateTable
CREATE TABLE "AttendanceReward" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT,
    "method" "PenaltyMethod" NOT NULL,
    "value" DECIMAL(10,2) NOT NULL,
    "maxLateDays" INTEGER NOT NULL DEFAULT 0,
    "maxAbsentDays" INTEGER NOT NULL DEFAULT 0,
    "maxLeaveDays" INTEGER,
    "branchId" UUID,
    "departmentId" UUID,
    "startMonth" DATE NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceReward_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceReward_name_key" ON "AttendanceReward"("name");

-- AddForeignKey
ALTER TABLE "AttendanceReward" ADD CONSTRAINT "AttendanceReward_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceReward" ADD CONSTRAINT "AttendanceReward_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

