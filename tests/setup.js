import "dotenv/config";

// Integration tests import Express without starting the server or scheduled jobs.
process.env.NODE_ENV = "test";
