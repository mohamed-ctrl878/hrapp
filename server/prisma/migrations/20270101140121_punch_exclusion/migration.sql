-- AlterTable
ALTER TABLE "AttendancePunch" ADD COLUMN     "excludeReason" TEXT,
ADD COLUMN     "excludedAt" TIMESTAMP(3),
ADD COLUMN     "excludedById" UUID;

