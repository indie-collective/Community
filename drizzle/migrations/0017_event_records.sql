CREATE TABLE `event_records` (
	`event_id` text PRIMARY KEY NOT NULL,
	`rkey` text NOT NULL,
	`uri` text,
	`cid` text,
	`hash` text,
	`error` text,
	`published_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `event_records_rkey_unique` ON `event_records` (`rkey`);