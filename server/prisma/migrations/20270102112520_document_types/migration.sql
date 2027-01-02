-- The fixed list of document types becomes a table that HR can edit. Existing documents keep their type.
ALTER TYPE "DocumentType" RENAME TO "DocumentTypeOld";

CREATE TABLE "DocumentType" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DocumentType_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DocumentType_name_key" ON "DocumentType"("name");

-- A starting point. HR can change any of it.
INSERT INTO "DocumentType" ("id", "name", "nameEn", "isRequired", "createdAt")
SELECT gen_random_uuid(), name, "nameEn", required, CURRENT_TIMESTAMP + position * INTERVAL '1 millisecond'
FROM (VALUES
    (1, 'صورة البطاقة', 'National ID', true),
    (2, 'شهادة الميلاد', 'Birth certificate', true),
    (3, 'المؤهل الدراسي', 'Qualification', true),
    (4, 'عقد العمل', 'Contract', true),
    (5, 'صحيفة الحالة الجنائية', 'Criminal record', true),
    (6, 'شهادة التجنيد', 'Military certificate', false),
    (7, 'برنت التأمينات', 'Insurance statement', false),
    (8, 'الشهادة الصحية', 'Health certificate', false),
    (9, 'أخرى', 'Other', false)
) AS defaults (position, name, "nameEn", required);

ALTER TABLE "EmployeeDocument" ADD COLUMN "typeId" UUID;
UPDATE "EmployeeDocument" d SET "typeId" = t."id" FROM "DocumentType" t
WHERE t."nameEn" = CASE d."type"::text WHEN 'NATIONAL_ID' THEN 'National ID' WHEN 'QUALIFICATION' THEN 'Qualification' WHEN 'CONTRACT' THEN 'Contract' ELSE 'Other' END;
ALTER TABLE "EmployeeDocument" ALTER COLUMN "typeId" SET NOT NULL;
ALTER TABLE "EmployeeDocument" DROP COLUMN "type";
DROP TYPE "DocumentTypeOld";
CREATE INDEX "EmployeeDocument_typeId_idx" ON "EmployeeDocument"("typeId");
ALTER TABLE "EmployeeDocument" ADD CONSTRAINT "EmployeeDocument_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "DocumentType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "DocumentExemption" (
    "employeeId" UUID NOT NULL,
    "typeId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DocumentExemption_pkey" PRIMARY KEY ("employeeId", "typeId")
);
CREATE INDEX "DocumentExemption_typeId_idx" ON "DocumentExemption"("typeId");
ALTER TABLE "DocumentExemption" ADD CONSTRAINT "DocumentExemption_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DocumentExemption" ADD CONSTRAINT "DocumentExemption_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "DocumentType"("id") ON DELETE CASCADE ON UPDATE CASCADE;
