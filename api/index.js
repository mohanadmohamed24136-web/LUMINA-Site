// Vercel entry point.
//
// Files in /api are the only ones Vercel turns into Serverless Functions, so the
// Express app is exported from here and server.js keeps its own listen guard for
// local use. The app is exported, not the HTTP server: Vercel owns the listener.
module.exports = require('../server.js');
