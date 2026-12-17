UPDATE "Menu"
SET "showInSidebar" = FALSE,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "path" LIKE '/admin/customer-gst%';
