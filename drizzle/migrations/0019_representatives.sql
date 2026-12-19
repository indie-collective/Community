CREATE TABLE `representatives` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`person_id` text NOT NULL,
	`did` text NOT NULL,
	`status` text NOT NULL,
	`proof` text,
	`reason` text,
	`shown` integer DEFAULT false NOT NULL,
	`decided_by_id` text,
	`decided_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`decided_by_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "representatives_status" CHECK("representatives"."status" in ('pending', 'verified', 'refused', 'removed', 'left'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `representatives_active` ON `representatives` (`organization_id`,`person_id`) WHERE status in ('pending', 'verified');--> statement-breakpoint
CREATE INDEX `representatives_person` ON `representatives` (`person_id`);--> statement-breakpoint
ALTER TABLE `organizations` ADD `bsky_did` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `bsky_did_handle` text;