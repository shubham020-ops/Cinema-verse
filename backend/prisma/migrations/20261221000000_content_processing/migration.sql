CREATE TABLE "ContentSource" (
  "id" UUID NOT NULL,
  "movieId" UUID,
  "provider" VARCHAR(60) NOT NULL,
  "externalId" VARCHAR(240) NOT NULL,
  "originalUrl" TEXT,
  "sourceReference" TEXT NOT NULL,
  "mediaType" VARCHAR(40) NOT NULL,
  "licenseName" VARCHAR(240) NOT NULL,
  "attribution" TEXT,
  "rightsStatus" VARCHAR(40) NOT NULL DEFAULT 'pending',
  "processingAllowed" BOOLEAN NOT NULL DEFAULT false,
  "availability" VARCHAR(40) NOT NULL DEFAULT 'unknown',
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ContentSource_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ContentSource_provider_externalId_key" ON "ContentSource"("provider", "externalId");
CREATE INDEX "ContentSource_movieId_idx" ON "ContentSource"("movieId");
ALTER TABLE "ContentSource" ADD CONSTRAINT "ContentSource_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE TABLE "MediaProcessingJob" (
  "id" UUID NOT NULL,
  "sourceId" UUID NOT NULL,
  "status" VARCHAR(40) NOT NULL DEFAULT 'queued',
  "outputReference" TEXT,
  "errorSummary" VARCHAR(240),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MediaProcessingJob_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MediaProcessingJob_sourceId_createdAt_idx" ON "MediaProcessingJob"("sourceId", "createdAt");
CREATE INDEX "MediaProcessingJob_status_createdAt_idx" ON "MediaProcessingJob"("status", "createdAt");
ALTER TABLE "MediaProcessingJob" ADD CONSTRAINT "MediaProcessingJob_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "ContentSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
