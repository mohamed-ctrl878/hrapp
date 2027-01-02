-- CreateTable
CREATE TABLE "EmployeePhoto" (
    "employeeId" UUID NOT NULL,
    "storedName" TEXT,
    "mimeType" TEXT,
    "hash" TEXT,
    "deviceId" UUID,
    "isManual" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeePhoto_pkey" PRIMARY KEY ("employeeId")
);

-- CreateTable
CREATE TABLE "DevicePhotoCheck" (
    "employeeId" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevicePhotoCheck_pkey" PRIMARY KEY ("employeeId","deviceId")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmployeePhoto_storedName_key" ON "EmployeePhoto"("storedName");

-- CreateIndex
CREATE INDEX "EmployeePhoto_deviceId_idx" ON "EmployeePhoto"("deviceId");

-- CreateIndex
CREATE INDEX "DevicePhotoCheck_deviceId_idx" ON "DevicePhotoCheck"("deviceId");

-- AddForeignKey
ALTER TABLE "EmployeePhoto" ADD CONSTRAINT "EmployeePhoto_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeePhoto" ADD CONSTRAINT "EmployeePhoto_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevicePhotoCheck" ADD CONSTRAINT "DevicePhotoCheck_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevicePhotoCheck" ADD CONSTRAINT "DevicePhotoCheck_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE CASCADE ON UPDATE CASCADE;

