-- Preserve existing genre assignments as initial site categories.
CREATE TABLE "MovieCategory" (
    "movieId" UUID NOT NULL,
    "genreId" UUID NOT NULL,
    CONSTRAINT "MovieCategory_pkey" PRIMARY KEY ("movieId", "genreId")
);
CREATE INDEX "MovieCategory_genreId_movieId_idx" ON "MovieCategory"("genreId", "movieId");
ALTER TABLE "MovieCategory" ADD CONSTRAINT "MovieCategory_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MovieCategory" ADD CONSTRAINT "MovieCategory_genreId_fkey" FOREIGN KEY ("genreId") REFERENCES "Genre"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "MovieCategory" ("movieId", "genreId") SELECT "movieId", "genreId" FROM "MovieGenre";

-- Reuse existing genres and add the standard selectable categories when absent.
INSERT INTO "Genre" ("id", "name", "slug", "createdAt")
SELECT gen_random_uuid(), name, slug, CURRENT_TIMESTAMP FROM (VALUES
 ('Action','action'), ('Adventure','adventure'), ('Animation','animation'),
 ('Comedy','comedy'), ('Crime','crime'), ('Documentary','documentary'),
 ('Drama','drama'), ('Fantasy','fantasy'), ('Horror','horror'), ('Mystery','mystery'),
 ('Romance','romance'), ('Science Fiction','science-fiction'), ('Thriller','thriller'), ('War','war'),
 ('Western','western'), ('Family','family'), ('Music','music'), ('History','history'), ('Other','other')
) AS categories(name, slug)
ON CONFLICT DO NOTHING;

ALTER TABLE "TMDBImportJob" ADD COLUMN "categoryIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
CREATE TABLE "ContentActivity" (
    "id" UUID NOT NULL,
    "movieId" UUID NOT NULL,
    "viewerKey" VARCHAR(64) NOT NULL,
    "kind" VARCHAR(24) NOT NULL,
    "bucket" TIMESTAMP(3) NOT NULL,
    "progressSeconds" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContentActivity_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ContentActivity_movieId_viewerKey_kind_bucket_key" ON "ContentActivity"("movieId", "viewerKey", "kind", "bucket");
CREATE INDEX "ContentActivity_createdAt_kind_movieId_idx" ON "ContentActivity"("createdAt", "kind", "movieId");
CREATE INDEX "ContentActivity_movieId_createdAt_idx" ON "ContentActivity"("movieId", "createdAt");
ALTER TABLE "ContentActivity" ADD CONSTRAINT "ContentActivity_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;
