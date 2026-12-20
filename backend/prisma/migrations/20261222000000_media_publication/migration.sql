ALTER TABLE "ContentSource" ADD COLUMN "redistributionAllowed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "MediaProcessingJob" ADD COLUMN "publishedUrl" TEXT,
  ADD COLUMN "publishedPrefix" TEXT,
  ADD COLUMN "publishedAt" TIMESTAMP(3);
