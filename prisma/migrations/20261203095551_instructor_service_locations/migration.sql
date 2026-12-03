-- CreateTable
CREATE TABLE "instructor_service_locations" (
    "id" UUID NOT NULL,
    "instructor_id" UUID NOT NULL,
    "place_id" VARCHAR(255) NOT NULL,
    "formatted_address" VARCHAR(300) NOT NULL,
    "area" VARCHAR(160),
    "city" VARCHAR(120),
    "state" VARCHAR(120),
    "pincode" VARCHAR(10),
    "lat" DECIMAL(10,7) NOT NULL,
    "lng" DECIMAL(10,7) NOT NULL,
    "is_base" BOOLEAN NOT NULL DEFAULT false,
    "preference_order" INTEGER NOT NULL DEFAULT 0,
    "area_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "instructor_service_locations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "instructor_service_locations_instructor_id_is_base_idx" ON "instructor_service_locations"("instructor_id", "is_base");

-- CreateIndex
CREATE INDEX "instructor_service_locations_area_id_idx" ON "instructor_service_locations"("area_id");

-- CreateIndex
CREATE INDEX "instructor_service_locations_pincode_idx" ON "instructor_service_locations"("pincode");

-- CreateIndex
CREATE UNIQUE INDEX "instructor_service_locations_instructor_id_place_id_key" ON "instructor_service_locations"("instructor_id", "place_id");

-- AddForeignKey
ALTER TABLE "instructor_service_locations" ADD CONSTRAINT "instructor_service_locations_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "instructor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_service_locations" ADD CONSTRAINT "instructor_service_locations_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "service_areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
