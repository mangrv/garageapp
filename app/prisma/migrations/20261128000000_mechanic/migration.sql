-- Mechanic: repair cases, versioned reports, credit ledger, product catalog.
-- Also drops User.aiApiKey (personal API keys removed in Phase 0; 0 stored values on 2026-11-28).
-- Rollback to an older image: ALTER TABLE "User" ADD COLUMN "aiApiKey" TEXT; (new tables can stay).

-- AlterTable
ALTER TABLE "User" DROP COLUMN "aiApiKey",
ADD COLUMN     "laborRate" INTEGER;

-- CreateTable
CREATE TABLE "RepairCase" (
    "id" TEXT NOT NULL,
    "carId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'symptom',
    "status" TEXT NOT NULL DEFAULT 'open',
    "decision" TEXT NOT NULL DEFAULT 'undecided',
    "lang" TEXT NOT NULL DEFAULT 'en',
    "intake" JSONB NOT NULL,
    "safetyLevel" TEXT,
    "latestReportId" TEXT,
    "jobId" TEXT,
    "serviceRecordId" TEXT,
    "outcome" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RepairCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepairReport" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "input" JSONB NOT NULL,
    "result" JSONB,
    "prescreen" TEXT,
    "requestedById" TEXT NOT NULL,
    "model" TEXT,
    "promptVersion" TEXT,
    "error" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RepairReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepairQuote" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "shopName" TEXT,
    "quotedAt" TIMESTAMP(3),
    "total" DOUBLE PRECISION,
    "laborRate" DOUBLE PRECISION,
    "items" JSONB,
    "warranty" TEXT,
    "shopSaid" TEXT,
    "filename" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RepairQuote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepairNote" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RepairNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiCreditLedger" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "feature" TEXT NOT NULL DEFAULT 'mechanic_check',
    "kind" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiCreditLedger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "priceCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "interval" TEXT,
    "checksIncluded" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RepairCase_jobId_key" ON "RepairCase"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "RepairCase_serviceRecordId_key" ON "RepairCase"("serviceRecordId");

-- CreateIndex
CREATE INDEX "RepairCase_carId_status_idx" ON "RepairCase"("carId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "RepairReport_idempotencyKey_key" ON "RepairReport"("idempotencyKey");

-- CreateIndex
CREATE INDEX "RepairReport_status_createdAt_idx" ON "RepairReport"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RepairReport_caseId_version_key" ON "RepairReport"("caseId", "version");

-- CreateIndex
CREATE INDEX "AiCreditLedger_userId_feature_idx" ON "AiCreditLedger"("userId", "feature");

-- CreateIndex
CREATE UNIQUE INDEX "AiCreditLedger_sourceType_sourceId_kind_key" ON "AiCreditLedger"("sourceType", "sourceId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "Product_sku_key" ON "Product"("sku");

-- AddForeignKey
ALTER TABLE "RepairCase" ADD CONSTRAINT "RepairCase_carId_fkey" FOREIGN KEY ("carId") REFERENCES "Car"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepairCase" ADD CONSTRAINT "RepairCase_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepairReport" ADD CONSTRAINT "RepairReport_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "RepairCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepairQuote" ADD CONSTRAINT "RepairQuote_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "RepairCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepairNote" ADD CONSTRAINT "RepairNote_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "RepairCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiCreditLedger" ADD CONSTRAINT "AiCreditLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Validation price list (inactive until payments launch; prices are data, edit in DB/admin)
INSERT INTO "Product" ("id","sku","name","kind","priceCents","currency","interval","checksIncluded","active","sortOrder","updatedAt") VALUES
 ('prod_plus_month','plus_month','GarageMeet Plus (monthly)','subscription',799,'usd','month',20,false,10,CURRENT_TIMESTAMP),
 ('prod_plus_year','plus_year','GarageMeet Plus (yearly)','subscription',5999,'usd','year',20,false,20,CURRENT_TIMESTAMP),
 ('prod_check_1','check_1','Mechanic check','single',299,'usd',NULL,1,false,30,CURRENT_TIMESTAMP),
 ('prod_check_5','check_5','Mechanic 5-check pack','credit_pack',999,'usd',NULL,5,false,40,CURRENT_TIMESTAMP),
 ('prod_business_month','business_month','GarageMeet Business (monthly)','subscription',2999,'usd','month',0,false,50,CURRENT_TIMESTAMP);
