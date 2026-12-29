CREATE TABLE "files" (
	"repo_id" bigint,
	"name" text,
	"bytes" bytea NOT NULL,
	CONSTRAINT "files_pkey" PRIMARY KEY("repo_id","name")
);
--> statement-breakpoint
CREATE TABLE "repos" (
	"id" bigint PRIMARY KEY,
	"name" text NOT NULL,
	"seen" text,
	"commit" text,
	"missing_since" timestamp with time zone,
	"fault" text,
	"tree" text,
	"entry_id" text UNIQUE
);
--> statement-breakpoint
CREATE TABLE "waiting_facts" (
	"type" text PRIMARY KEY,
	"id" text NOT NULL,
	"fact" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_repo_id_repos_id_fkey" FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE;