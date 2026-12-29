-- Add the details collected by the Founder calendar form without replacing events.
ALTER TABLE "CalendarEvent"
ADD COLUMN "attendees" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "location" TEXT,
ADD COLUMN "notes" TEXT;
