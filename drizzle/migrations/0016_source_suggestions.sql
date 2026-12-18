CREATE TABLE `source_stops` (
	`record_type` text NOT NULL,
	`record_id` text NOT NULL,
	`person_id` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`record_type`, `record_id`),
	FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `suggestions` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`record_type` text NOT NULL,
	`record_id` text NOT NULL,
	`field` text NOT NULL,
	`before` text,
	`after` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`decided_by_id` text,
	`decided_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`decided_by_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "suggestions_status" CHECK("suggestions"."status" in ('pending', 'accepted', 'rejected'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `suggestions_pending` ON `suggestions` (`source_id`,`field`) WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX `suggestions_source_id` ON `suggestions` (`source_id`);--> statement-breakpoint
CREATE INDEX `suggestions_record` ON `suggestions` (`status`,`record_type`,`record_id`);--> statement-breakpoint
ALTER TABLE `sources` ADD `removed_at` integer;