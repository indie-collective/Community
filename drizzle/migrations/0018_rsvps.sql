CREATE TABLE `rsvp_accounts` (
	`person_id` text PRIMARY KEY NOT NULL,
	`did` text,
	`session` text,
	`status` text NOT NULL,
	`since` integer,
	`error` text,
	`tried_at` integer,
	FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "rsvp_accounts_status" CHECK("rsvp_accounts"."status" in ('connected', 'lost', 'off'))
);
--> statement-breakpoint
CREATE TABLE `rsvp_records` (
	`person_id` text NOT NULL,
	`event_id` text NOT NULL,
	`rkey` text NOT NULL,
	`uri` text,
	PRIMARY KEY(`person_id`, `event_id`),
	FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE cascade
);
