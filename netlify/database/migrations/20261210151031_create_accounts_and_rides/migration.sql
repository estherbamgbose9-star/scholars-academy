CREATE TYPE "account_role" AS ENUM('passenger', 'driver');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" text PRIMARY KEY,
	"role" "account_role" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"passenger_id" text NOT NULL,
	"driver_id" text,
	"pickup" text NOT NULL,
	"destination" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "rides_assignment_check" CHECK (("driver_id" is null) = ("accepted_at" is null))
);
--> statement-breakpoint
CREATE INDEX "rides_passenger_created_idx" ON "rides" ("passenger_id","created_at");--> statement-breakpoint
CREATE INDEX "rides_driver_created_idx" ON "rides" ("driver_id","created_at");--> statement-breakpoint
ALTER TABLE "rides" ADD CONSTRAINT "rides_passenger_id_accounts_id_fkey" FOREIGN KEY ("passenger_id") REFERENCES "accounts"("id");--> statement-breakpoint
ALTER TABLE "rides" ADD CONSTRAINT "rides_driver_id_accounts_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "accounts"("id");