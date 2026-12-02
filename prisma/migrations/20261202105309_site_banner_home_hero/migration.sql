-- CreateTable
CREATE TABLE "site_banners" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(60) NOT NULL,
    "image_key" VARCHAR(300),
    "sub_title" VARCHAR(60) NOT NULL,
    "title_line1" VARCHAR(40) NOT NULL,
    "title_line2" VARCHAR(40),
    "title_highlight" VARCHAR(40),
    "description" VARCHAR(300) NOT NULL,
    "primary_label" VARCHAR(40) NOT NULL,
    "primary_href" VARCHAR(200) NOT NULL,
    "secondary_label" VARCHAR(40),
    "secondary_href" VARCHAR(200),
    "review_text" VARCHAR(120),
    "review_stars" INTEGER NOT NULL DEFAULT 5,
    "side_sub_title" VARCHAR(60),
    "side_title_line1" VARCHAR(40),
    "side_title_line2" VARCHAR(40),
    "side_description" VARCHAR(160),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "updated_by_admin_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_banners_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "site_banners_slug_key" ON "site_banners"("slug");

-- AddForeignKey
ALTER TABLE "site_banners" ADD CONSTRAINT "site_banners_updated_by_admin_id_fkey" FOREIGN KEY ("updated_by_admin_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
