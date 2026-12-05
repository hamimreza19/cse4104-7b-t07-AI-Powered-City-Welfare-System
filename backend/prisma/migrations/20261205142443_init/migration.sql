-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('citizen', 'moderator', 'administrator');

-- CreateEnum
CREATE TYPE "review_status" AS ENUM ('pending', 'verified', 'rejected');

-- CreateEnum
CREATE TYPE "subscription_topic" AS ENUM ('waterlogging', 'outage');

-- CreateEnum
CREATE TYPE "authority_type" AS ENUM ('electricity', 'city_corporation');

-- CreateEnum
CREATE TYPE "city_category" AS ENUM ('garbage', 'damaged_road', 'pothole', 'broken_streetlight', 'drainage', 'other');

-- CreateEnum
CREATE TYPE "city_status" AS ENUM ('submitted', 'under_review', 'forwarded', 'in_progress', 'resolved');

-- CreateEnum
CREATE TYPE "item_type" AS ENUM ('lost', 'found');

-- CreateEnum
CREATE TYPE "item_status" AS ENUM ('active', 'claimed', 'returned', 'removed');

-- CreateEnum
CREATE TYPE "claim_status" AS ENUM ('pending', 'approved', 'rejected');

-- CreateTable
CREATE TABLE "users" (
    "id" SERIAL NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(150) NOT NULL,
    "phone" VARCHAR(20),
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "user_role" NOT NULL DEFAULT 'citizen',
    "preferred_language" VARCHAR(5) DEFAULT 'en',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "areas" (
    "id" SERIAL NOT NULL,
    "name_en" VARCHAR(120) NOT NULL,
    "name_bn" VARCHAR(120),
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),

    CONSTRAINT "areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "authorities" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "type" "authority_type" NOT NULL,
    "contact_email" VARCHAR(150),

    CONSTRAINT "authorities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "area_subscriptions" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "area_id" INTEGER NOT NULL,
    "topic" "subscription_topic" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "area_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "type" VARCHAR(30) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "message" TEXT NOT NULL,
    "related_type" VARCHAR(30),
    "related_id" INTEGER,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "email_sent" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moderation_logs" (
    "id" SERIAL NOT NULL,
    "actor_id" INTEGER NOT NULL,
    "action" VARCHAR(50) NOT NULL,
    "target_type" VARCHAR(50) NOT NULL,
    "target_id" INTEGER NOT NULL,
    "note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "moderation_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "waterlogging_news" (
    "id" SERIAL NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "summary" TEXT,
    "source_name" VARCHAR(150) NOT NULL,
    "url" VARCHAR(500),
    "language" VARCHAR(5),
    "published_at" TIMESTAMPTZ(6),
    "area_id" INTEGER,
    "location_uncertain" BOOLEAN NOT NULL DEFAULT false,
    "is_waterlogging" BOOLEAN,
    "nlp_confidence" DECIMAL(4,3),
    "status" "review_status" NOT NULL DEFAULT 'pending',
    "reviewed_by" INTEGER,
    "reviewed_at" TIMESTAMPTZ(6),
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "waterlogging_news_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "waterlogging_reports" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "area_id" INTEGER,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "description" TEXT NOT NULL,
    "photo_url" VARCHAR(500),
    "observed_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "review_status" NOT NULL DEFAULT 'pending',
    "reviewed_by" INTEGER,
    "reviewed_at" TIMESTAMPTZ(6),
    "merged_into" INTEGER,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "waterlogging_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outage_notices" (
    "id" SERIAL NOT NULL,
    "authority_id" INTEGER NOT NULL,
    "area_id" INTEGER NOT NULL,
    "created_by" INTEGER NOT NULL,
    "start_time" TIMESTAMPTZ(6) NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "reason" VARCHAR(300),
    "source" VARCHAR(200) NOT NULL,
    "is_cancelled" BOOLEAN NOT NULL DEFAULT false,
    "restored_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outage_notices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outage_observations" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "area_id" INTEGER NOT NULL,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "description" VARCHAR(500),
    "observed_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outage_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "city_reports" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "area_id" INTEGER,
    "category" "city_category" NOT NULL,
    "description" TEXT NOT NULL,
    "photo_url" VARCHAR(500) NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "status" "city_status" NOT NULL DEFAULT 'submitted',
    "forwarded_to" INTEGER,
    "duplicate_of" INTEGER,
    "ai_category" "city_category",
    "ai_summary" TEXT,
    "ai_severity" VARCHAR(20),
    "is_spam" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "city_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "city_report_updates" (
    "id" SERIAL NOT NULL,
    "report_id" INTEGER NOT NULL,
    "updated_by" INTEGER NOT NULL,
    "new_status" "city_status" NOT NULL,
    "note" VARCHAR(300),
    "proof_photo_url" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "city_report_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lost_found_items" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "area_id" INTEGER,
    "item_type" "item_type" NOT NULL,
    "item_name" VARCHAR(150) NOT NULL,
    "category" VARCHAR(50) NOT NULL,
    "description" TEXT NOT NULL,
    "photo_url" VARCHAR(500) NOT NULL,
    "event_date" DATE NOT NULL,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "status" "item_status" NOT NULL DEFAULT 'active',
    "verification_question" VARCHAR(300),
    "gd_number" VARCHAR(50),
    "gd_police_station" VARCHAR(120),
    "gd_date" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lost_found_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lost_found_matches" (
    "id" SERIAL NOT NULL,
    "lost_item_id" INTEGER NOT NULL,
    "found_item_id" INTEGER NOT NULL,
    "similarity_score" DECIMAL(4,3) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lost_found_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claims" (
    "id" SERIAL NOT NULL,
    "item_id" INTEGER NOT NULL,
    "claimant_id" INTEGER NOT NULL,
    "proof_description" TEXT NOT NULL,
    "proof_photo_url" VARCHAR(500),
    "verification_answer" VARCHAR(300),
    "status" "claim_status" NOT NULL DEFAULT 'pending',
    "reviewed_by" INTEGER,
    "reviewed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lost_found_messages" (
    "id" SERIAL NOT NULL,
    "item_id" INTEGER NOT NULL,
    "sender_id" INTEGER NOT NULL,
    "receiver_id" INTEGER NOT NULL,
    "message" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lost_found_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listing_reports" (
    "id" SERIAL NOT NULL,
    "item_id" INTEGER NOT NULL,
    "reporter_id" INTEGER NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "status" "review_status" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "area_subscriptions_user_id_area_id_topic_key" ON "area_subscriptions"("user_id", "area_id", "topic");

-- CreateIndex
CREATE INDEX "notifications_user_id_is_read_idx" ON "notifications"("user_id", "is_read");

-- CreateIndex
CREATE INDEX "moderation_logs_created_at_idx" ON "moderation_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "waterlogging_news_url_key" ON "waterlogging_news"("url");

-- CreateIndex
CREATE INDEX "waterlogging_news_is_archived_published_at_idx" ON "waterlogging_news"("is_archived", "published_at");

-- CreateIndex
CREATE INDEX "waterlogging_reports_area_id_status_idx" ON "waterlogging_reports"("area_id", "status");

-- CreateIndex
CREATE INDEX "waterlogging_reports_observed_at_idx" ON "waterlogging_reports"("observed_at");

-- CreateIndex
CREATE INDEX "outage_notices_area_id_start_time_idx" ON "outage_notices"("area_id", "start_time");

-- CreateIndex
CREATE INDEX "outage_observations_area_id_observed_at_idx" ON "outage_observations"("area_id", "observed_at");

-- CreateIndex
CREATE INDEX "city_reports_status_category_idx" ON "city_reports"("status", "category");

-- CreateIndex
CREATE INDEX "city_reports_area_id_idx" ON "city_reports"("area_id");

-- CreateIndex
CREATE INDEX "city_report_updates_report_id_idx" ON "city_report_updates"("report_id");

-- CreateIndex
CREATE INDEX "lost_found_items_item_type_category_status_idx" ON "lost_found_items"("item_type", "category", "status");

-- CreateIndex
CREATE INDEX "lost_found_items_area_id_event_date_idx" ON "lost_found_items"("area_id", "event_date");

-- CreateIndex
CREATE UNIQUE INDEX "lost_found_matches_lost_item_id_found_item_id_key" ON "lost_found_matches"("lost_item_id", "found_item_id");

-- CreateIndex
CREATE INDEX "claims_item_id_status_idx" ON "claims"("item_id", "status");

-- CreateIndex
CREATE INDEX "lost_found_messages_item_id_created_at_idx" ON "lost_found_messages"("item_id", "created_at");

-- AddForeignKey
ALTER TABLE "area_subscriptions" ADD CONSTRAINT "area_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "area_subscriptions" ADD CONSTRAINT "area_subscriptions_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_logs" ADD CONSTRAINT "moderation_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waterlogging_news" ADD CONSTRAINT "waterlogging_news_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waterlogging_news" ADD CONSTRAINT "waterlogging_news_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waterlogging_reports" ADD CONSTRAINT "waterlogging_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waterlogging_reports" ADD CONSTRAINT "waterlogging_reports_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waterlogging_reports" ADD CONSTRAINT "waterlogging_reports_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waterlogging_reports" ADD CONSTRAINT "waterlogging_reports_merged_into_fkey" FOREIGN KEY ("merged_into") REFERENCES "waterlogging_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outage_notices" ADD CONSTRAINT "outage_notices_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "authorities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outage_notices" ADD CONSTRAINT "outage_notices_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outage_notices" ADD CONSTRAINT "outage_notices_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outage_observations" ADD CONSTRAINT "outage_observations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outage_observations" ADD CONSTRAINT "outage_observations_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "city_reports" ADD CONSTRAINT "city_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "city_reports" ADD CONSTRAINT "city_reports_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "city_reports" ADD CONSTRAINT "city_reports_forwarded_to_fkey" FOREIGN KEY ("forwarded_to") REFERENCES "authorities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "city_reports" ADD CONSTRAINT "city_reports_duplicate_of_fkey" FOREIGN KEY ("duplicate_of") REFERENCES "city_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "city_report_updates" ADD CONSTRAINT "city_report_updates_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "city_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "city_report_updates" ADD CONSTRAINT "city_report_updates_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lost_found_items" ADD CONSTRAINT "lost_found_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lost_found_items" ADD CONSTRAINT "lost_found_items_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lost_found_matches" ADD CONSTRAINT "lost_found_matches_lost_item_id_fkey" FOREIGN KEY ("lost_item_id") REFERENCES "lost_found_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lost_found_matches" ADD CONSTRAINT "lost_found_matches_found_item_id_fkey" FOREIGN KEY ("found_item_id") REFERENCES "lost_found_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claims" ADD CONSTRAINT "claims_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "lost_found_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claims" ADD CONSTRAINT "claims_claimant_id_fkey" FOREIGN KEY ("claimant_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claims" ADD CONSTRAINT "claims_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lost_found_messages" ADD CONSTRAINT "lost_found_messages_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "lost_found_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lost_found_messages" ADD CONSTRAINT "lost_found_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lost_found_messages" ADD CONSTRAINT "lost_found_messages_receiver_id_fkey" FOREIGN KEY ("receiver_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_reports" ADD CONSTRAINT "listing_reports_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "lost_found_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_reports" ADD CONSTRAINT "listing_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
