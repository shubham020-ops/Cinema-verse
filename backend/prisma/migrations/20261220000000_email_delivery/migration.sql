CREATE TABLE "EmailDelivery" (
    "jobKey" VARCHAR(200) NOT NULL,
    "providerId" VARCHAR(100),
    "kind" VARCHAR(40) NOT NULL,
    "status" VARCHAR(40) NOT NULL,
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EmailDelivery_pkey" PRIMARY KEY ("jobKey")
);
CREATE UNIQUE INDEX "EmailDelivery_providerId_key" ON "EmailDelivery"("providerId");
CREATE INDEX "EmailDelivery_status_lastCheckedAt_idx" ON "EmailDelivery"("status", "lastCheckedAt");
